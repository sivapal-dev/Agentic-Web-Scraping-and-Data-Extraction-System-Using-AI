import log from 'electron-log'

let genAI = null
let model = null

const DEFAULT_PROMPT = `
You are an expert web scraping orchestrator. Given a target URL and goals, output a concise JSON plan with:
- engine: one of ["cheerio","cheerio-dynamic","playwright","puppeteer"]
- selectors: object with keys text, images, videos, audio, links (CSS selectors, keep simple and robust)
- pagination: { enabled: boolean, nextSelector?: string }
- maxPages: integer (1-10)
- waitAfterLoadMs: integer milliseconds (200-2000)
- userAgent: optional custom UA, else empty
- notes: short guidance

Rules:
- Stay within given domain; do not suggest crawling other origins.
- Be conservative: prefer maxPages <= 5 unless instructed otherwise.
- Avoid sensitive paths (login/admin) unless explicitly requested.
- Keep selectors short and general; avoid brittle ids.
Return JSON only, no prose.
`

export async function ensureModel(apiKey, modelName = 'gemini-2.5-flash') {
  if (model) return model
  if (!apiKey) throw new Error('GEMINI_API_KEY missing')
  try {
    const { GoogleGenerativeAI } = await import('@google/generative-ai')
    genAI = new GoogleGenerativeAI(apiKey)
    model = genAI.getGenerativeModel({ model: modelName })
    return model
  } catch (err) {
    log.error('Gemini init failed', err)
    throw err
  }
}

export async function generatePlan({
  apiKey,
  url,
  goal = 'scrape relevant content',
  constraints = {}
}) {
  const m = await ensureModel(apiKey)
  const prompt = buildPrompt(url, goal, constraints)
  try {
    const res = await m.generateContent(prompt)
    const text =
      res?.response?.text?.() || res?.response?.candidates?.[0]?.content?.parts?.[0]?.text || ''
    const plan = safeParseJson(text)
    return normalizePlan(plan, constraints)
  } catch (err) {
    log.error('Gemini plan error', err)
    throw err
  }
}

function buildPrompt(url, goal, constraints) {
  const maxPages = Math.min(Math.max(Number(constraints.maxPages) || 3, 1), 10)
  const allowDomains = Array.isArray(constraints.allowDomains)
    ? constraints.allowDomains.join(', ')
    : 'target domain only'
  const extra = constraints.extra || ''
  return `${DEFAULT_PROMPT}
Target URL: ${url}
Goal: ${goal}
Max pages: ${maxPages}
Allowed domains: ${allowDomains}
Additional constraints: ${extra}
Return JSON only.`
}

function safeParseJson(txt) {
  try {
    const cleaned = txt
      .trim()
      .replace(/```json/gi, '')
      .replace(/```/g, '')
    return JSON.parse(cleaned)
  } catch {
    return {}
  }
}

function normalizePlan(plan, constraints) {
  const engines = ['cheerio', 'cheerio-dynamic', 'playwright', 'puppeteer']
  const engine = engines.includes(plan.engine) ? plan.engine : 'cheerio'
  const selectors = {
    text: plan?.selectors?.text || 'p, h1, h2, h3, h4, h5, h6, li',
    images: plan?.selectors?.images || 'img[src]',
    videos: plan?.selectors?.videos || 'video source[src], video[src]',
    audio: plan?.selectors?.audio || 'audio source[src], audio[src]',
    links: plan?.selectors?.links || 'a[href]'
  }
  const maxPages = Math.min(Math.max(plan.maxPages || constraints.maxPages || 3, 1), 10)
  const waitAfterLoadMs = clamp(
    plan.waitAfterLoadMs || constraints.waitAfterLoadMs || 800,
    200,
    4000
  )
  const pagination = {
    enabled: !!(plan.pagination?.enabled || plan.pagination?.nextSelector),
    nextSelector: plan.pagination?.nextSelector || constraints.nextSelector || ''
  }
  return {
    engine,
    selectors,
    maxPages,
    waitAfterLoadMs,
    pagination,
    userAgent: plan.userAgent || '',
    notes: plan.notes || '',
    raw: plan
  }
}

function clamp(v, min, max) {
  const n = Number(v) || 0
  return Math.min(Math.max(n, min), max)
}
