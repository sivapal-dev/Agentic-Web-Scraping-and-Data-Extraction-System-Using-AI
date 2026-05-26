import fs from 'fs'
import path from 'path'
import axios from 'axios'
import cheerio from 'cheerio'
import log from 'electron-log'
import { Parser as Json2CsvParser } from 'json2csv'

const ROTATING_UA_POOL = [
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122.0.0.0 Safari/537.36',
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 13_5) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Safari/605.1.15',
  'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/121.0.0.0 Safari/537.36',
  'Mozilla/5.0 (iPhone; CPU iPhone OS 16_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/16.0 Mobile/15E148 Safari/604.1'
]

const pickUA = () => ROTATING_UA_POOL[Math.floor(Math.random() * ROTATING_UA_POOL.length)]

const MEMORY_FILE = 'agent_memory.json'
const EMBEDDINGS_FILE = 'agent_embeddings.json'
const OUTPUT_DIR = 'agent_outputs'

const MAX_PROMPT_HTML_CHARS = 60000
const MAX_HEURISTIC_CHARS = 12000
const CHUNK_SIZE = 2000
const TOP_K = 6

function ensureDir(filePath) {
  try {
    fs.mkdirSync(path.dirname(filePath), { recursive: true })
  } catch { }
}

function loadJson(filePath, fallback) {
  try {
    return JSON.parse(fs.readFileSync(filePath, 'utf8'))
  } catch {
    return fallback
  }
}

function saveJson(filePath, data) {
  ensureDir(filePath)
  fs.writeFileSync(filePath, JSON.stringify(data, null, 2), 'utf8')
}

export function createAgent({ dataDir, apiKey, modelName = 'gemini-2.5-flash' }) {
  const memoryPath = path.join(dataDir, MEMORY_FILE)
  const embedPath = path.join(dataDir, EMBEDDINGS_FILE)
  const outputDir = path.join(dataDir, OUTPUT_DIR)

  const memory = loadJson(memoryPath, { history: [] })
  const embeddings = loadJson(embedPath, { vectors: [], metas: [] })

  const persist = () => {
    saveJson(memoryPath, memory)
    saveJson(embedPath, embeddings)
  }

  const rotateHeaders = () => ({
    'User-Agent': pickUA(),
    'Accept-Language': 'en-US,en;q=0.9',
    Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8'
  })

  const fetchResilient = async (url, maxAttempts = 4, timeout = 30000) => {
    let lastErr
    for (let i = 1; i <= maxAttempts; i++) {
      try {
        const headers = rotateHeaders()
        const res = await axios.get(url, { headers, timeout, validateStatus: () => true })
        if (res.status >= 400) throw new Error(`HTTP ${res.status}`)
        if (!res.data || typeof res.data !== 'string') throw new Error('Empty body')
        return res.data
      } catch (e) {
        lastErr = e
        await new Promise((r) => setTimeout(r, 800 + Math.random() * 1200))
      }
    }
    throw lastErr
  }

  const chunkText = (text, size = CHUNK_SIZE) => {
    const chunks = []
    for (let i = 0; i < text.length; i += size) {
      chunks.push(text.slice(i, i + size))
    }
    return chunks
  }

  const summarizeDomStats = ($) => {
    const tagCounts = {}
    $('*').each((_, el) => {
      const tag = el.tagName?.toLowerCase()
      if (!tag) return
      tagCounts[tag] = (tagCounts[tag] || 0) + 1
    })
    const topTags = Object.entries(tagCounts)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 5)
      .map(([tag, count]) => ({ tag, count }))

    const uniq = (arr) => Array.from(new Set(arr.filter(Boolean)))
    const pickAttr = (selector, attr) =>
      uniq(
        $(selector)
          .map((_, el) => $(el).attr(attr) || '')
          .get()
      )

    const images = pickAttr('img[src]', 'src').slice(0, 20)
    const links = pickAttr('a[href]', 'href').slice(0, 30)
    const videos = pickAttr('video[src], video source[src]', 'src').slice(0, 15)
    const audio = pickAttr('audio[src], audio source[src]', 'src').slice(0, 15)
    const documents = pickAttr('a[href$=".pdf"], a[href$=".doc"], a[href$=".docx"]', 'href').slice(
      0,
      15
    )
    const archives = pickAttr('a[href$=".zip"], a[href$=".rar"], a[href$=".7z"]', 'href').slice(
      0,
      15
    )
    const hls = pickAttr('video[src*=".m3u8"], source[src*=".m3u8"]', 'src').slice(0, 10)

    return {
      topTags,
      totalLinks: $('a').length,
      totalImages: $('img').length,
      totalTables: $('table').length,
      images,
      links,
      videos,
      audio,
      documents,
      archives,
      hls
    }
  }

  const extractTables = ($, maxTables = 3, maxRows = 30) => {
    const tables = []
    $('table')
      .slice(0, maxTables)
      .each((_, table) => {
        const rows = []
        $(table)
          .find('tr')
          .slice(0, maxRows)
          .each((_, tr) => {
            const cells = $(tr)
              .find('th,td')
              .map((_, c) => $(c).text().trim().replace(/\s+/g, ' '))
              .get()
            if (cells.length) rows.push(cells)
          })
        if (!rows.length) return
        const headers = rows[0].map((h, i) => h || `col_${i + 1}`)
        const dataRows = rows.slice(1)
        const mapped = dataRows.map((r) => {
          const o = {}
          r.forEach((v, i) => (o[headers[i] || `col_${i + 1}`] = v))
          return o
        })
        tables.push({
          headers: headers.slice(0, 20),
          row_count: mapped.length,
          rows: mapped.slice(0, 20)
        })
      })
    return tables
  }

  const htmlHeuristics = ($) => {
    const stats = summarizeDomStats($)
    const tables = extractTables($)
    const metaTitle = $('title').first().text().trim()
    return { stats, tables, metaTitle, ...stats }
  }

  const embedChunks = async (chunks) => {
    const { GoogleGenerativeAI } = await import('@google/generative-ai')
    const gen = new GoogleGenerativeAI(apiKey)
    const model = gen.getGenerativeModel({ model: 'gemini-embedding-001' })
    const vectors = []
    for (const c of chunks) {
      const res = await model.embedContent(c)
      vectors.push(res?.embedding?.values || [])
    }
    return vectors
  }

  const cosineSim = (a, b) => {
    let dot = 0,
      na = 0,
      nb = 0
    for (let i = 0; i < a.length && i < b.length; i++) {
      dot += a[i] * b[i]
      na += a[i] * a[i]
      nb += b[i] * b[i]
    }
    const denom = Math.sqrt(na) * Math.sqrt(nb) || 1
    return dot / denom
  }

  const searchEmbeddings = (queryVec, topK = TOP_K) => {
    const scored = embeddings.vectors.map((v, idx) => ({
      score: cosineSim(queryVec, v),
      meta: embeddings.metas[idx]
    }))
    return scored.sort((a, b) => b.score - a.score).slice(0, topK)
  }

  const addEmbeddings = (vecs, metas) => {
    embeddings.vectors.push(...vecs)
    embeddings.metas.push(...metas)
    persist()
  }

  const buildPrompt = ({ url, prompt, heuristics, retrieved }) => {
    const ctx = retrieved
      .map((r, i) => `# Snippet ${i + 1} (score ${r.score.toFixed(3)}):\n${r.meta.chunk}`)
      .join('\n')
    return `
You are an expert web data extractor.
URL: ${url}
User goal: ${prompt}
DOM stats: ${JSON.stringify(heuristics.stats)}
Meta title: ${heuristics.metaTitle}
Tables (sample): ${JSON.stringify(heuristics.tables.slice(0, 2))}

Relevant snippets:
${ctx}

Return JSON with:
- summary: short summary
- key_points: array of strings
- tables: array of table objects if present
- links: top links found (max 20)
- images: top images (max 20)
- data: structured objects if inferable
`
  }

  const callGeminiWithRetry = async (prompt, maxRetries = 3) => {
    const { GoogleGenerativeAI } = await import('@google/generative-ai')
    const gen = new GoogleGenerativeAI(apiKey)
    const model = gen.getGenerativeModel({ model: modelName })
    let lastErr
    for (let attempt = 1; attempt <= maxRetries; attempt++) {
      try {
        const res = await model.generateContent(prompt)
        return res?.response?.text?.() || ''
      } catch (e) {
        lastErr = e
        const is503 = e?.message?.includes('503') || e?.message?.includes('overloaded')
        if (is503 && attempt < maxRetries) {
          const delay = Math.min(2000 * Math.pow(2, attempt - 1), 10000)
          log.warn(`Gemini 503, retrying in ${delay}ms (attempt ${attempt}/${maxRetries})`)
          await new Promise((r) => setTimeout(r, delay))
          continue
        }
        throw e
      }
    }
    throw lastErr
  }

  const runAgent = async ({ url, prompt: userPrompt }) => {
    const html = await fetchResilient(url)
    const $ = cheerio.load(html)
    const heur = htmlHeuristics($)
    const bodyText = $('body').text().trim().replace(/\s+/g, ' ')
    const trimmed = bodyText.slice(0, MAX_PROMPT_HTML_CHARS)
    const chunks = chunkText(trimmed, CHUNK_SIZE)
    const chunkMetas = chunks.map((c, i) => ({ url, idx: i, chunk: c }))
    const chunkVecs = await embedChunks(chunks.slice(0, 30))
    addEmbeddings(chunkVecs, chunkMetas.slice(0, chunkVecs.length))

    // Query embedding
    const queryVec = (await embedChunks([userPrompt]))[0]
    const retrieved = searchEmbeddings(queryVec, TOP_K)

    const prompt = buildPrompt({ url, prompt: userPrompt, heuristics: heur, retrieved })
    const text = await callGeminiWithRetry(prompt, 3)

    memory.history.unshift({ ts: Date.now(), url, prompt: userPrompt, summary: text.slice(0, 500) })
    memory.history = memory.history.slice(0, 200)
    persist()

    // Persist outputs (JSON + CSV)
    const stamp = new Date().toISOString().replace(/[:.]/g, '-')
    ensureDir(outputDir + path.sep + 'stub')
    const jsonPath = path.join(outputDir, `super_agent_${stamp}.json`)
    const csvPath = path.join(outputDir, `super_agent_${stamp}.csv`)

    const jsonOut = {
      ts: stamp,
      url,
      prompt: userPrompt,
      summary: text,
      heuristics: heur,
      retrieved
    }
    saveJson(jsonPath, jsonOut)

    const csvRows = [
      { field: 'ts', value: stamp },
      { field: 'url', value: url },
      { field: 'prompt', value: userPrompt },
      { field: 'summary', value: text.replace(/\s+/g, ' ').slice(0, 5000) },
      { field: 'metaTitle', value: heur.metaTitle || '' },
      { field: 'topTags', value: JSON.stringify(heur.stats?.topTags || []) },
      { field: 'tables', value: JSON.stringify(heur.tables || []) },
      {
        field: 'retrieved_snippets',
        value: (retrieved || [])
          .map((r) => r.meta?.chunk?.slice(0, 300) || '')
          .filter(Boolean)
          .join(' || ')
      }
    ]
    try {
      const parser = new Json2CsvParser({ fields: ['field', 'value'] })
      const csv = parser.parse(csvRows)
      fs.writeFileSync(csvPath, csv, 'utf8')
    } catch (e) {
      log.error('superAgent csv write failed', e)
    }

    return {
      summary: text,
      heuristics: heur,
      retrieved,
      images: heur.images || [],
      videos: heur.videos || [],
      audio: heur.audio || [],
      hls: heur.hls || [],
      documents: heur.documents || [],
      archives: heur.archives || [],
      links: heur.links || [],
      rawHtmlSample: html.slice(0, MAX_HEURISTIC_CHARS),
      files: { json: jsonPath, csv: csvPath }
    }
  }

  return { runAgent }
}
