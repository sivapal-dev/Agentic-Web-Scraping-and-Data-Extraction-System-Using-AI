import { app, shell, BrowserWindow, ipcMain, dialog } from 'electron'
import { join, basename } from 'path'
import { electronApp, optimizer, is } from '@electron-toolkit/utils'
import icon from '../../resources/icon.png?asset'
import log from 'electron-log'
import axios from 'axios'
import fs from 'fs'
import cheerio from 'cheerio'
import sanitize from 'sanitize-filename'
import { Parser as Json2CsvParser } from 'json2csv'
import {
  generatePlan as generateGeminiPlan,
  ensureModel as ensureGeminiModel
} from './agent/geminiAgent.js'
import { createAgent as createSuperAgent } from './agent/superAgent.js'
let Database = null
let historyDb = null
let historyDbReady = false
let superAgent = null

let puppeteer, playwright, crawleeLib

let mainWindow
let currentScrape = { active: false, controller: null, cleanup: null }

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

const DEFAULT_UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122.0.0.0 Safari/537.36'
const ROTATING_UA_POOL = [
  DEFAULT_UA,
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 13_5) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Safari/605.1.15',
  'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/121.0.0.0 Safari/537.36',
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:120.0) Gecko/20100101 Firefox/120.0'
]
const pickUA = () => ROTATING_UA_POOL[Math.floor(Math.random() * ROTATING_UA_POOL.length)]

const buildCookieHeader = (cookies = [], host) => {
  try {
    const parts = []
    for (const c of cookies) {
      if (!c || !c.name) continue
      if (!c.domain || host.endsWith(String(c.domain).replace(/^\./, ''))) {
        parts.push(`${c.name}=${c.value}`)
      }
    }
    return parts.join('; ')
  } catch {
    return ''
  }
}

const getSettingsPath = () => join(app.getPath('userData'), 'settings.json')
const readSettings = () => {
  try {
    return JSON.parse(fs.readFileSync(getSettingsPath(), 'utf8'))
  } catch {
    return {}
  }
}
const writeSettings = (obj) => {
  try {
    fs.mkdirSync(app.getPath('userData'), { recursive: true })
    fs.writeFileSync(getSettingsPath(), JSON.stringify(obj, null, 2))
  } catch { }
}

const saveScrapeArtifacts = (result, { url = '', engine = '' } = {}) => {
  try {
    const stamp = new Date().toISOString().replace(/[:.]/g, '-')
    const outDir = join(app.getPath('userData'), 'scrape_outputs')
    fs.mkdirSync(outDir, { recursive: true })
    const baseName = sanitize(`${engine || 'scrape'}_${stamp}.json`)
    const jsonPath = join(outDir, baseName)
    fs.writeFileSync(jsonPath, JSON.stringify({ ts: stamp, url, engine, result }, null, 2), 'utf8')

    const rows = []
    const pushList = (type, list) => {
      ; (list || []).forEach((v) => {
        if (v && typeof v === 'object') rows.push({ type, value: JSON.stringify(v) })
        else rows.push({ type, value: String(v || '') })
      })
    }
    pushList('text', result?.text)
    pushList('images', result?.images)
    pushList('videos', result?.videos)
    pushList('audio', result?.audio)
    pushList('hls', result?.hls)
    pushList('documents', result?.documents)
    pushList('archives', result?.archives)
    pushList('links', result?.links)
    pushList('custom', result?.custom)

    const parser = new Json2CsvParser({ fields: ['type', 'value'] })
    const csv = parser.parse(rows)
    const csvPath = join(outDir, sanitize(`${engine || 'scrape'}_${stamp}.csv`))
    fs.writeFileSync(csvPath, csv, 'utf8')

    return { jsonPath, csvPath }
  } catch (e) {
    log.error('saveScrapeArtifacts failed', e)
    return {}
  }
}

async function initHistoryDb() {
  if (historyDbReady) return
  try {
    if (!Database) {
      Database = (await import('better-sqlite3')).default
    }
    const dbPath = join(process.cwd(), 'history.sqlite')
    historyDb = new Database(dbPath)
    historyDb.exec(`CREATE TABLE IF NOT EXISTS history(
      id TEXT PRIMARY KEY,
      ts INTEGER,
      session TEXT,
      type TEXT,
      summary TEXT,
      data TEXT,
      pinned INTEGER DEFAULT 0
    );
    CREATE INDEX IF NOT EXISTS idx_history_ts ON history(ts DESC);
    `)
    historyDbReady = true
    try {
      const row = historyDb.prepare('SELECT COUNT(1) as c FROM history').get()
      if (row.c === 0) {
        const s = readSettings()
          ; (s.history || []).forEach((h) => {
            try {
              historyDb
                .prepare(
                  'INSERT OR IGNORE INTO history(id,ts,session,type,summary,data,pinned) VALUES(?,?,?,?,?,?,?)'
                )
                .run(
                  h.id || Date.now().toString(36) + Math.random().toString(36).slice(2, 8),
                  h.ts || Date.now(),
                  h.session || 'legacy',
                  h.type || '',
                  h.summary || '',
                  JSON.stringify(h.data || {}),
                  h.pinned ? 1 : 0
                )
            } catch { }
          })
      }
    } catch { }
  } catch (e) {
    log.error('History DB init failed', e)
  }
}

function createWindow() {
  const settings = readSettings()
  const win = settings.window || {}
  mainWindow = new BrowserWindow({
    width: Math.max(600, Number(win.width) || 900),
    height: Math.max(400, Number(win.height) || 670),
    ...(Number.isFinite(win.x) && Number.isFinite(win.y)
      ? { x: Math.trunc(win.x), y: Math.trunc(win.y) }
      : {}),
    show: false,
    frame: false,
    titleBarStyle: 'hidden',
    autoHideMenuBar: true,
    ...(process.platform === 'linux' ? { icon } : {}),
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      sandbox: false,
      webviewTag: true,
      nodeIntegration: false,
      contextIsolation: true
    }
  })

  mainWindow.on('ready-to-show', () => {
    if (win.isMaximized) mainWindow.maximize()
    mainWindow.show()
  })

  mainWindow.webContents.setWindowOpenHandler((details) => {
    shell.openExternal(details.url)
    return { action: 'deny' }
  })

  mainWindow.webContents.session.webRequest.onBeforeSendHeaders(
    { urls: ['*://*/*'] },
    (details, callback) => {
      const headers = { ...details.requestHeaders }
      if (!headers['User-Agent']) {
        headers['User-Agent'] = DEFAULT_UA
      }
      if (!headers['Accept-Language']) {
        headers['Accept-Language'] = 'en-US,en;q=0.9'
      }
      if (!headers['Accept']) {
        headers['Accept'] =
          'text/html,application/xhtml+xml,application/xml;q=0.9,image/webp,*/*;q=0.8'
      }
      if (!headers['Accept-Encoding']) {
        headers['Accept-Encoding'] = 'gzip, deflate, br'
      }
      if (!headers['DNT']) {
        headers['DNT'] = '1'
      }
      if (!headers['Connection']) {
        headers['Connection'] = 'keep-alive'
      }
      if (!headers['Upgrade-Insecure-Requests']) {
        headers['Upgrade-Insecure-Requests'] = '1'
      }
      callback({ requestHeaders: headers })
    }
  )

  if (is.dev && process.env['ELECTRON_RENDERER_URL']) {
    mainWindow.loadURL(process.env['ELECTRON_RENDERER_URL'])
  } else {
    mainWindow.loadFile(join(__dirname, '../renderer/index.html'))
  }

  let saveTimer
  const saveWindowState = () => {
    try {
      const current = readSettings()
      const bounds = mainWindow.isMaximized()
        ? mainWindow.getNormalBounds()
        : mainWindow.getBounds()
      const next = { ...current, window: { ...bounds, isMaximized: mainWindow.isMaximized() } }
      writeSettings(next)
    } catch { }
  }
  const queueSave = () => {
    clearTimeout(saveTimer)
    saveTimer = setTimeout(saveWindowState, 300)
  }
  mainWindow.on('resize', queueSave)
  mainWindow.on('move', queueSave)
  mainWindow.on('close', saveWindowState)
}

app.whenReady().then(() => {
  electronApp.setAppUserModelId('com.electron')

  app.on('browser-window-created', (_, window) => {
    optimizer.watchWindowShortcuts(window)
  })

  ipcMain.on('ping', () => console.log('pong'))

  const createWindowAndRestore = async () => {
    await initHistoryDb()
    try {
      if (!superAgent) {
        superAgent = createSuperAgent({
          dataDir: app.getPath('userData'),
          apiKey: process.env.GEMINI_API_KEY || "AIzaSyDpDXGrPdlX2vDwXcscdjkECmGScus3_uM",
          modelName: process.env.GEMINI_MODEL || 'gemini-2.5-pro'
        })
      }
    } catch (e) {
      log.error('superAgent init failed', e)
    }
    createWindow()
  }
  createWindowAndRestore()

  initHistoryDb()
  ipcMain.handle('history:init', async () => {
    try {
      await initHistoryDb()
      if (!historyDbReady) return { ready: false, error: 'init failed' }
      const dbPath = join(process.cwd(), 'history.sqlite')
      return { ready: true, path: dbPath }
    } catch (e) {
      return { ready: false, error: e?.message || String(e) }
    }
  })

  ipcMain.handle('history:add', async (_e, entry) => {
    await initHistoryDb()
    if (!historyDbReady) return null
    try {
      const id = entry.id || Date.now().toString(36) + Math.random().toString(36).slice(2, 8)
      const ts = entry.ts || Date.now()
      historyDb
        .prepare(
          'INSERT INTO history(id,ts,session,type,summary,data,pinned) VALUES(?,?,?,?,?,?,?)'
        )
        .run(
          id,
          ts,
          entry.session || 'default',
          entry.type || '',
          entry.summary || '',
          JSON.stringify(entry.data || {}),
          entry.pinned ? 1 : 0
        )
      return {
        id,
        ts,
        session: entry.session || 'default',
        type: entry.type || '',
        summary: entry.summary || '',
        data: entry.data || {},
        pinned: !!entry.pinned
      }
    } catch (e) {
      log.error(e)
      return null
    }
  })
  ipcMain.handle('history:list', async (_e, { limit = 500 } = {}) => {
    await initHistoryDb()
    if (!historyDbReady) return []
    try {
      const rows = historyDb
        .prepare(
          'SELECT id,ts,session,type,summary,data,pinned FROM history ORDER BY pinned DESC, ts DESC LIMIT ?'
        )
        .all(limit)
      return rows.map((r) => ({ ...r, data: safeParseJson(r.data), pinned: !!r.pinned }))
    } catch (e) {
      log.error(e)
      return []
    }
  })
  ipcMain.handle('history:update', async (_e, { id, summary, pinned }) => {
    await initHistoryDb()
    if (!historyDbReady) return false
    try {
      const sets = []
      const params = []
      if (typeof summary === 'string') {
        sets.push('summary = ?')
        params.push(summary)
      }
      if (typeof pinned === 'boolean') {
        sets.push('pinned = ?')
        params.push(pinned ? 1 : 0)
      }
      if (!sets.length) return false
      params.push(id)
      historyDb.prepare(`UPDATE history SET ${sets.join(', ')} WHERE id = ?`).run(...params)
      return true
    } catch (e) {
      log.error(e)
      return false
    }
  })
  ipcMain.handle('history:delete', async (_e, { id }) => {
    await initHistoryDb()
    if (!historyDbReady) return false
    try {
      historyDb.prepare('DELETE FROM history WHERE id = ?').run(id)
      return true
    } catch (e) {
      log.error(e)
      return false
    }
  })

  function safeParseJson(s) {
    try {
      return JSON.parse(s)
    } catch {
      return {}
    }
  }

  const sendLog = (line) => mainWindow.webContents.send('log:line', line)

  ipcMain.handle('agent:plan', async (_e, { url, goal, constraints }) => {
    try {
      const apiKey = process.env.GEMINI_API_KEY
      if (!apiKey) throw new Error('GEMINI_API_KEY not set')
      const plan = await generateGeminiPlan({
        apiKey,
        url,
        goal: goal || 'scrape relevant content',
        constraints: constraints || {}
      })
      return { ok: true, plan }
    } catch (e) {
      log.error('agent:plan', e)
      return { ok: false, error: e?.message || String(e) }
    }
  })

  ipcMain.handle('agent:super', async (_e, { url, prompt }) => {
    try {
      const apiKey = process.env.GEMINI_API_KEY
      if (!apiKey) throw new Error('GEMINI_API_KEY not set')
      if (!superAgent) {
        superAgent = createSuperAgent({
          dataDir: app.getPath('userData'),
          apiKey,
          modelName: process.env.GEMINI_MODEL || 'gemini-2.5-flash'
        })
      }
      const result = await superAgent.runAgent({ url, prompt })
      return { ok: true, result }
    } catch (e) {
      log.error('agent:super', e)
      return { ok: false, error: e?.message || String(e) }
    }
  })

  ipcMain.handle('file:save', async (_e, { sourcePath, defaultName, filters }) => {
    try {
      const { canceled, filePath } = await dialog.showSaveDialog(mainWindow, {
        title: 'Save File',
        defaultPath: defaultName || 'download',
        filters: filters || [{ name: 'All Files', extensions: ['*'] }]
      })
      if (canceled || !filePath) return { ok: false, canceled: true }

      fs.copyFileSync(sourcePath, filePath)
      return { ok: true, filePath }
    } catch (e) {
      log.error('file:save', e)
      return { ok: false, error: e?.message || String(e) }
    }
  })

  ipcMain.handle('scrape:start', async (_e, payload) => {
    const { url, engine, options } = payload || {}
    const sendProgress = (message) => mainWindow.webContents.send('scrape:progress', { message })
    try {
      if (currentScrape.active) {
        throw new Error('A scrape is already running')
      }

      const controller = new AbortController()
      currentScrape = { active: true, controller, cleanup: null }
      const opts = { ...(options || {}), abortSignal: controller.signal }
      sendProgress(`Starting scrape with ${engine} -> ${url}`)
      let result
      if (engine === 'cheerio') {
        result = await scrapeWithCheerio(url, opts, sendProgress)
      } else if (engine === 'cheerio-dynamic') {
        result = await scrapeWithCheerioCrawl(url, opts, sendProgress)
      } else if (engine === 'crawlee') {
        if (!crawleeLib) crawleeLib = await import('crawlee')
        result = await scrapeWithCrawlee(url, opts, sendProgress)
      } else if (engine === 'puppeteer') {
        if (!puppeteer) puppeteer = (await import('puppeteer')).default

        result = await (async () => {
          const browser = await puppeteer.launch({ headless: 'new' })

          currentScrape.cleanup = async () => {
            try {
              await browser.close()
            } catch { }
          }
          try {
            const r = await scrapeWithPuppeteer(url, { ...opts, __browser: browser }, sendProgress)
            return r
          } finally {
            try {
              await browser.close()
            } catch { }
          }
        })()
      } else if (engine === 'playwright') {
        if (!playwright) playwright = await import('playwright')
        result = await (async () => {
          const browser = await playwright.chromium.launch({ headless: true })
          currentScrape.cleanup = async () => {
            try {
              await browser.close()
            } catch { }
          }
          try {
            const r = await scrapeWithPlaywright(url, { ...opts, __browser: browser }, sendProgress)
            return r
          } finally {
            try {
              await browser.close()
            } catch { }
          }
        })()
      } else {
        throw new Error('Unknown engine')
      }
      if (!currentScrape.controller?.aborted) {
        const files = saveScrapeArtifacts(result, { url, engine })
        const mediaMapped = {
          images: result.images || [],
          videos: result.videos || [],
          audio: result.audio || [],
          hls: result.hls || [],
          documents: result.documents || [],
          archives: result.archives || [],
          links: result.links || [],
          text: result.text || [],
          custom: result.custom || []
        }
        mainWindow.webContents.send('scrape:result', { ...mediaMapped, files })
        sendProgress('Completed')
      }
    } catch (err) {
      log.error(err)
      const aborted =
        err?.name === 'CanceledError' ||
        err?.name === 'AbortError' ||
        currentScrape.controller?.aborted
      mainWindow.webContents.send('scrape:error', {
        message: aborted ? 'Scrape canceled' : err?.message || String(err)
      })
    } finally {
      currentScrape = { active: false, controller: null, cleanup: null }
    }
  })

  ipcMain.handle('scrape:stop', async () => {
    try {
      if (!currentScrape.active) return false
      try {
        currentScrape.controller?.abort()
      } catch { }
      try {
        await currentScrape.cleanup?.()
      } catch { }
      mainWindow.webContents.send('scrape:error', { message: 'Scrape canceled' })
      return true
    } finally {
      currentScrape = { active: false, controller: null, cleanup: null }
    }
  })

  ipcMain.handle('export:data', async (_e, { format, data }) => {
    try {
      const { canceled, filePath } = await dialog.showSaveDialog(mainWindow, {
        title: 'Export data',
        defaultPath: `export-${Date.now()}.${format === 'sqlite' ? 'sqlite' : format}`
      })
      if (canceled || !filePath) return false
      if (format === 'json') {
        fs.writeFileSync(filePath, JSON.stringify(data, null, 2))
      } else if (format === 'csv') {
        const rows = []
        for (const [k, arr] of Object.entries(data)) {
          for (const v of arr)
            rows.push({ type: k, value: typeof v === 'string' ? v : JSON.stringify(v) })
        }
        const parser = new Json2CsvParser({ fields: ['type', 'value'] })
        fs.writeFileSync(filePath, parser.parse(rows))
      } else if (format === 'sqlite') {
        if (!Database) {
          try {
            Database = (await import('better-sqlite3')).default
          } catch (e) {
            throw new Error(
              'SQLite export requires optional dependency better-sqlite3. Install it first.'
            )
          }
        }
        const db = new Database(filePath)
        db.exec('CREATE TABLE IF NOT EXISTS results(type TEXT, value TEXT)')
        const stmt = db.prepare('INSERT INTO results(type,value) VALUES(?, ?)')
        const tx = db.transaction((rows) => rows.forEach((r) => stmt.run(r.type, r.value)))
        const rows = []
        for (const [k, arr] of Object.entries(data)) {
          for (const v of arr)
            rows.push({ type: k, value: typeof v === 'string' ? v : JSON.stringify(v) })
        }
        tx(rows)
        db.close()
      }
      return true
    } catch (e) {
      log.error(e)
      return false
    }
  })

  ipcMain.handle('export:custom', async (_e, { format, items }) => {
    try {
      if (!Array.isArray(items)) throw new Error('No custom items provided')
      const { canceled, filePath } = await dialog.showSaveDialog(mainWindow, {
        title: 'Export custom items',
        defaultPath: `custom-${Date.now()}.${format === 'sqlite' ? 'sqlite' : format}`
      })
      if (canceled || !filePath) return false
      if (format === 'json') {
        fs.writeFileSync(filePath, JSON.stringify(items, null, 2))
      } else if (format === 'csv') {
        const rows = items.map((it) => ({
          label: it.label || '',
          selector: it.selector || '',
          tag: it.tag || '',
          text: (it.text || '').replace(/\s+/g, ' ').trim(),
          link: it.link || '',
          images: JSON.stringify(it.images || []),
          attrs: JSON.stringify(it.attrs || {}),
          html: it.html || ''
        }))
        const parser = new Json2CsvParser({
          fields: ['label', 'selector', 'tag', 'text', 'link', 'images', 'attrs', 'html']
        })
        fs.writeFileSync(filePath, parser.parse(rows))
      } else if (format === 'sqlite') {
        if (!Database) {
          try {
            Database = (await import('better-sqlite3')).default
          } catch (e) {
            throw new Error(
              'SQLite export requires optional dependency better-sqlite3. Install it first.'
            )
          }
        }
        const db = new Database(filePath)
        db.exec(`CREATE TABLE IF NOT EXISTS custom_items(
          label TEXT,
          selector TEXT,
          tag TEXT,
          text TEXT,
          link TEXT,
          images TEXT,
          attrs TEXT,
          html TEXT
        )`)
        const stmt = db.prepare(
          'INSERT INTO custom_items(label,selector,tag,text,link,images,attrs,html) VALUES(?,?,?,?,?,?,?,?)'
        )
        const tx = db.transaction((list) =>
          list.forEach((r) =>
            stmt.run(
              r.label,
              r.selector,
              r.tag,
              r.text,
              r.link,
              JSON.stringify(r.images || []),
              JSON.stringify(r.attrs || {}),
              r.html || ''
            )
          )
        )
        tx(items)
        db.close()
      } else {
        throw new Error('Unknown format')
      }
      return true
    } catch (e) {
      log.error(e)
      return false
    }
  })

  ipcMain.handle('download:media', async (_e, { items }) => {
    try {
      if (!Array.isArray(items) || items.length === 0) return false

      const extFromUrl = (u) => {
        try {
          const url = new URL(u)
          const name = basename(url.pathname)
          const m = name.match(/\.([a-z0-9]{2,5})(?:$|\?)/i)
          if (m) return m[1].toLowerCase()
          const fmt = (
            url.searchParams.get('format') ||
            url.searchParams.get('ext') ||
            ''
          ).toLowerCase()
          if (fmt && /^[a-z0-9]{2,5}$/.test(fmt)) return fmt

          const qName =
            url.searchParams.get('filename') ||
            url.searchParams.get('name') ||
            url.searchParams.get('file')
          const m2 = (qName || '').match(/\.([a-z0-9]{2,5})$/i)
          if (m2) return m2[1].toLowerCase()
        } catch { }
        return ''
      }
      const extFromContentType = (ct) => {
        if (!ct) return ''
        ct = String(ct).toLowerCase()
        if (ct.includes('image/png')) return 'png'
        if (ct.includes('image/jpeg')) return 'jpg'
        if (ct.includes('image/gif')) return 'gif'
        if (ct.includes('image/webp')) return 'webp'
        if (ct.includes('image/svg')) return 'svg'
        if (ct.includes('video/mp4')) return 'mp4'
        if (ct.includes('video/webm')) return 'webm'
        if (ct.includes('video/quicktime')) return 'mov'
        if (ct.includes('audio/mpeg')) return 'mp3'
        if (ct.includes('audio/mp4')) return 'm4a'
        if (ct.includes('audio/aac')) return 'aac'
        if (ct.includes('audio/ogg')) return 'ogg'
        if (ct.includes('application/pdf')) return 'pdf'
        if (ct.includes('application/zip')) return 'zip'
        if (ct.includes('application/x-7z-compressed')) return '7z'
        if (ct.includes('application/x-rar-compressed')) return 'rar'
        return ''
      }
      const defaultExtForType = (t) =>
        ({ image: 'png', video: 'mp4', audio: 'mp3', document: 'pdf', archive: 'zip' })[t] || 'bin'
      const filenameStemFromUrl = (u) => {
        try {
          const url = new URL(u)
          const name = basename(url.pathname) || ''
          const qName =
            url.searchParams.get('filename') ||
            url.searchParams.get('name') ||
            url.searchParams.get('file')
          const raw = (qName || name || 'file').trim()
          return raw.replace(/\.[a-z0-9]{2,5}$/i, '') || 'file'
        } catch {
          return 'file'
        }
      }

      const getDispositionName = (disposition) => {
        if (!disposition) return ''

        const m = /filename\*=UTF-8''([^;]+)|filename="?([^";]+)"?/i.exec(disposition)
        const raw = decodeURIComponent((m && (m[1] || m[2])) || '')
        return raw || ''
      }

      if (items.length === 1) {
        const item = items[0]
        const hintType = item.type
        const url = item.url

        let res
        try {
          res = await axios.get(url, { responseType: 'stream' })
        } catch (e) {
          log.error(e)
          return false
        }
        const ct = res.headers['content-type']
        const cd = res.headers['content-disposition']
        let nameFromCd = getDispositionName(cd)
        let stem = nameFromCd
          ? nameFromCd.replace(/\.[a-z0-9]{2,5}$/i, '')
          : filenameStemFromUrl(url)
        let ext =
          nameFromCd.match(/\.([a-z0-9]{2,5})$/i)?.[1] ||
          extFromUrl(url) ||
          extFromContentType(ct) ||
          defaultExtForType(hintType)
        const defaultName = sanitize(`${stem || 'file'}.${ext || 'bin'}`)
        const { canceled, filePath } = await dialog.showSaveDialog(mainWindow, {
          title: 'Save file',
          defaultPath: defaultName
        })
        if (canceled || !filePath) {
          try {
            res.data?.destroy()
          } catch { }
          return false
        }
        await new Promise((resolve, reject) => {
          const ws = fs.createWriteStream(filePath)
          res.data.pipe(ws)
          ws.on('finish', resolve)
          ws.on('error', reject)
        })
        sendLog(`Downloaded ${url} -> ${filePath}`)
        return true
      } else {
        const { canceled, filePaths } = await dialog.showOpenDialog(mainWindow, {
          title: 'Select a folder to save media into',
          properties: ['openDirectory', 'createDirectory']
        })
        if (canceled || !filePaths?.length) return false
        const outDir = filePaths[0]
        fs.mkdirSync(outDir, { recursive: true })
        let i = 0
        for (const item of items) {
          i++
          const hintType = item.type
          const url = item.url
          let ext = extFromUrl(url)
          let stem = filenameStemFromUrl(url)
          try {
            const res = await axios.get(url, { responseType: 'stream' })
            const ct = res.headers['content-type']
            if (!ext) ext = extFromContentType(ct)
            if (!ext && ct && /m3u8/.test(ct)) ext = 'm3u8'
            if (!ext) ext = defaultExtForType(hintType)
            const fileName = sanitize(`${i}-${stem}.${ext}`)
            const target = join(outDir, fileName)
            await new Promise((resolve, reject) => {
              const ws = fs.createWriteStream(target)
              res.data.pipe(ws)
              ws.on('finish', resolve)
              ws.on('error', reject)
            })
            sendLog(`Downloaded ${url} -> ${target}`)
          } catch (err) {
            log.error(err)
          }
        }
        return true
      }
    } catch (e) {
      log.error(e)
      return false
    }
  })

  ipcMain.handle('download:media:zip', async (_e, { items, label }) => {
    try {
      if (!Array.isArray(items) || items.length === 0) return false

      let archiver
      try {
        archiver = (await import('archiver')).default
      } catch (e) {
        throw new Error(
          'ZIP download requires dependency "archiver". Please install it: npm i archiver'
        )
      }

      const extFromUrl = (u) => {
        try {
          const url = new URL(u)
          const name = basename(url.pathname)
          const m = name.match(/\.([a-z0-9]{2,5})(?:$|\?)/i)
          if (m) return m[1].toLowerCase()
          const fmt = (
            url.searchParams.get('format') ||
            url.searchParams.get('ext') ||
            ''
          ).toLowerCase()
          if (fmt && /^[a-z0-9]{2,5}$/.test(fmt)) return fmt
          const qName =
            url.searchParams.get('filename') ||
            url.searchParams.get('name') ||
            url.searchParams.get('file')
          const m2 = (qName || '').match(/\.([a-z0-9]{2,5})$/i)
          if (m2) return m2[1].toLowerCase()
        } catch { }
        return ''
      }
      const extFromContentType = (ct) => {
        if (!ct) return ''
        ct = String(ct).toLowerCase()
        if (ct.includes('image/png')) return 'png'
        if (ct.includes('image/jpeg')) return 'jpg'
        if (ct.includes('image/gif')) return 'gif'
        if (ct.includes('image/webp')) return 'webp'
        if (ct.includes('image/svg')) return 'svg'
        if (ct.includes('video/mp4')) return 'mp4'
        if (ct.includes('video/webm')) return 'webm'
        if (ct.includes('video/quicktime')) return 'mov'
        if (ct.includes('audio/mpeg')) return 'mp3'
        if (ct.includes('audio/mp4')) return 'm4a'
        if (ct.includes('audio/aac')) return 'aac'
        if (ct.includes('audio/ogg')) return 'ogg'
        if (ct.includes('application/pdf')) return 'pdf'
        if (ct.includes('application/zip')) return 'zip'
        if (ct.includes('application/x-7z-compressed')) return '7z'
        if (ct.includes('application/x-rar-compressed')) return 'rar'
        return ''
      }
      const defaultExtForType = (t) =>
        ({ image: 'png', video: 'mp4', audio: 'mp3', document: 'pdf', archive: 'zip' })[t] || 'bin'
      const filenameStemFromUrl = (u) => {
        try {
          const url = new URL(u)
          const name = basename(url.pathname) || ''
          const qName =
            url.searchParams.get('filename') ||
            url.searchParams.get('name') ||
            url.searchParams.get('file')
          const raw = (qName || name || 'file').trim()
          return raw.replace(/\.[a-z0-9]{2,5}$/i, '') || 'file'
        } catch {
          return 'file'
        }
      }
      const folderForType = (t) =>
        ({
          image: 'images',
          video: 'videos',
          audio: 'audio',
          document: 'documents',
          archive: 'archives'
        })[t] || 'files'

      const { canceled, filePath } = await dialog.showSaveDialog(mainWindow, {
        title: 'Save media ZIP',
        defaultPath: `${label || 'media'}-${Date.now()}.zip`
      })
      if (canceled || !filePath) return false

      await new Promise(async (resolve, reject) => {
        try {
          const output = fs.createWriteStream(filePath)
          const archive = archiver('zip', { zlib: { level: 9 } })
          output.on('close', resolve)
          output.on('error', reject)
          archive.on('warning', (err) => {
            if (err?.code !== 'ENOENT') log.error(err)
          })
          archive.on('error', reject)
          archive.pipe(output)

          let i = 0
          for (const item of items) {
            i++
            const type = item.type
            const url = item.url
            try {
              const res = await axios.get(url, { responseType: 'stream' })
              const ct = res.headers['content-type']
              let ext = extFromUrl(url) || extFromContentType(ct)
              if (!ext && ct && /m3u8/.test(ct)) ext = 'm3u8'
              if (!ext) ext = defaultExtForType(type)
              const stem = filenameStemFromUrl(url)
              const fileName = sanitize(`${i}-${stem}.${ext}`)
              const sub = folderForType(type)
              archive.append(res.data, { name: `${sub}/${fileName}` })
              sendLog(`Queued for ZIP ${url} -> ${sub}/${fileName}`)
            } catch (err) {
              log.error(err)
            }
          }
          archive.finalize()
        } catch (e) {
          reject(e)
        }
      })
      return true
    } catch (e) {
      log.error(e)
      return false
    }
  })

  ipcMain.handle('auth:cookies:import', async () => {
    const { canceled, filePaths } = await dialog.showOpenDialog(mainWindow, {
      title: 'Import cookies JSON',
      filters: [{ name: 'JSON', extensions: ['json'] }],
      properties: ['openFile']
    })
    if (canceled || !filePaths?.length) return null
    try {
      const raw = fs.readFileSync(filePaths[0], 'utf8')
      const cookies = JSON.parse(raw)
      return cookies
    } catch (e) {
      log.error(e)
      return null
    }
  })

  ipcMain.handle('settings:get', () => readSettings())
  ipcMain.handle('settings:set', (_e, data) => {
    const current = readSettings()
    const next = { ...current, ...data }
    writeSettings(next)
    return next
  })
  ipcMain.handle('settings:reset', () => {
    writeSettings({})
    return {}
  })

  ipcMain.handle('window:minimize', () => {
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.minimize()
    }
  })

  ipcMain.handle('window:maximize', () => {
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.maximize()
    }
  })

  ipcMain.handle('window:unmaximize', () => {
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.unmaximize()
    }
  })

  ipcMain.handle('window:close', () => {
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.close()
    }
  })

  ipcMain.handle('window:is-maximized', () => {
    if (mainWindow && !mainWindow.isDestroyed()) {
      return mainWindow.isMaximized()
    }
    return false
  })

  let customWindow = null
  ipcMain.handle('custom:open', async (_e, payload) => {
    try {
      if (customWindow && !customWindow.isDestroyed()) {
        customWindow.focus()

        customWindow.webContents.send('custom:state', payload || {})
        return true
      }
      customWindow = new BrowserWindow({
        width: 1000,
        height: 720,
        title: 'Custom Workspace',
        autoHideMenuBar: true,
        webPreferences: {
          preload: join(__dirname, '../preload/index.js'),
          sandbox: false,
          webviewTag: true,
          nodeIntegration: false,
          contextIsolation: true
        }
      })
      customWindow.on('closed', () => {
        customWindow = null
      })
      if (is.dev && process.env['ELECTRON_RENDERER_URL']) {
        await customWindow.loadURL(process.env['ELECTRON_RENDERER_URL'] + '#/custom')
      } else {
        await customWindow.loadFile(join(__dirname, '../renderer/index.html'), { hash: 'custom' })
      }
      setTimeout(() => {
        try {
          customWindow?.webContents.send('custom:state', payload || {})
        } catch { }
      }, 400)
      return true
    } catch (e) {
      log.error('Failed to open custom window', e)
      return false
    }
  })

  let currentCustomScrape = { active: false, controller: null, cleanup: null }
  const sendCustomProgress = (msg) => {
    const payload = { message: msg, scope: 'custom' }
    try {
      mainWindow?.webContents.send('scrape:progress', payload)
    } catch { }
    try {
      customWindow &&
        !customWindow.isDestroyed() &&
        customWindow.webContents.send('scrape:progress', payload)
    } catch { }
  }
  const broadcastCustomResult = (result) => {
    try {
      mainWindow?.webContents.send('scrape:result', result)
    } catch { }
    try {
      if (customWindow && !customWindow.isDestroyed())
        customWindow.webContents.send('scrape:result', result)
    } catch { }
  }
  const broadcastCustomError = (err) => {
    try {
      mainWindow?.webContents.send('scrape:error', { message: err })
    } catch { }
    try {
      if (customWindow && !customWindow.isDestroyed())
        customWindow.webContents.send('scrape:error', { message: err })
    } catch { }
  }

  async function customExtractOnCheerio(
    url,
    { selectors = [], userAgent, cookies = [], abortSignal, waitAfterLoadMs = 0 }
  ) {
    const headers = { 'User-Agent': userAgent || DEFAULT_UA }
    try {
      const u = new URL(url)
      const cookie = buildCookieHeader(cookies, u.hostname)
      if (cookie) headers['Cookie'] = cookie
    } catch { }
    const res = await axios.get(url, { headers, signal: abortSignal })
    const $ = cheerio.load(res.data)
    const all = []
    const normalizeSelector = (sel) => {
      if (!sel) return sel
      let s = sel.trim()

      if (/^[A-Za-z0-9_-]+\.[A-Za-z0-9_.-]+$/.test(s) && !/[\s>#]/.test(s)) {
        s = '.' + s
      } else if (/^[A-Za-z0-9_-]+$/.test(s) && !/[#.>:\[\s]/.test(s)) {
        s = '.' + s
      }
      return s
    }
    for (const def of selectors) {
      try {
        const normSel = normalizeSelector(def.selector)
        const items = extractCustomElements($, url, normSel)

        const broad = /^(body|html|main|article|section|div)$/i.test(normSel.trim()) || def.deep
        let idx = 0
        for (const baseItem of items) {
          idx++
          let scoped = {}
          if (broad || baseItem.tag === 'body' || baseItem.tag === 'main') {
            scoped = scopedFullExtraction(baseItem.fullHtml || baseItem.html || '', url)
          }
          all.push({ ...baseItem, ...scoped, label: def.label, selector: normSel, page: 1 })
        }
        sendCustomProgress(`Custom[${def.label}] matched ${items.length}`)
      } catch { }
    }
    return all
  }

  async function customExtractWithPlaywright(
    startUrl,
    {
      selectors = [],
      maxPages = 1,
      pagination = {},
      userAgent,
      cookies = [],
      infiniteScroll = false,
      scrollTimeoutMs = 800,
      maxScrolls = 10,
      waitAfterLoadMs = 0,
      abortSignal
    }
  ) {
    if (!playwright) playwright = await import('playwright')
    const browser = await playwright.chromium.launch({ headless: true })
    const context = await browser.newContext({ userAgent: userAgent || DEFAULT_UA })
    if (Array.isArray(cookies) && cookies.length) {
      try {
        await context.addCookies(
          cookies
            .map((c) => ({
              ...c,
              url: c.url || (c.domain ? `https://${c.domain.replace(/^\./, '')}` : undefined)
            }))
            .filter((c) => c.url)
        )
      } catch { }
    }
    const page = await context.newPage()
    const results = []
    const buildPageUrl = (base, pageNum) => {
      if (pageNum === 1) return base
      if (pagination?.mode === 'param' && pagination.paramName) {
        const u = new URL(base)
        u.searchParams.set(pagination.paramName, String(pageNum))
        return u.toString()
      }
      if (pagination?.mode === 'append' && pagination.template) {
        return pagination.template.replace(/\{page\}/g, String(pageNum))
      }
      return base
    }
    for (let pg = 1; pg <= Math.max(1, maxPages); pg++) {
      if (abortSignal?.aborted) throw new Error('AbortError')
      const target = buildPageUrl(startUrl, pg)
      sendCustomProgress(`Loading page ${pg}/${maxPages}: ${target}`)
      await page.goto(target, { waitUntil: 'domcontentloaded', timeout: 60000 }).catch(() => { })
      if (infiniteScroll) {
        for (let i = 0; i < Math.min(maxScrolls, 20); i++) {
          if (abortSignal?.aborted) throw new Error('AbortError')
          await page.evaluate(() =>
            window.scrollTo({ top: document.body.scrollHeight, behavior: 'auto' })
          )
          await sleep(scrollTimeoutMs)
        }
      }
      if (waitAfterLoadMs) await sleep(waitAfterLoadMs)
      const normalizeSelector = (sel) => {
        if (!sel) return sel
        let s = sel.trim()
        if (/^[A-Za-z0-9_-]+\.[A-Za-z0-9_.-]+$/.test(s) && !/[\s>#]/.test(s)) {
          s = '.' + s
        } else if (/^[A-Za-z0-9_-]+$/.test(s) && !/[#.>:\[\s]/.test(s)) {
          s = '.' + s
        }
        return s
      }
      for (const def of selectors) {
        try {
          const sel = normalizeSelector(def.selector)

          try {
            await page.waitForSelector(sel, { timeout: 800 })
          } catch { }
          const domItems = await page.evaluate((selector) => {
            try {
              const nodes = Array.from(document.querySelectorAll(selector))
              return nodes.slice(0, 500).map((el) => {
                const tag = (el.tagName || 'div').toLowerCase()
                const getAbs = (u) => {
                  try {
                    return new URL(u, document.location.href).toString()
                  } catch {
                    return u
                  }
                }
                const a = el.querySelector('a[href]')
                const firstLink = a ? getAbs(a.getAttribute('href')) : ''
                const images = Array.from(el.querySelectorAll('img[src]'))
                  .slice(0, 10)
                  .map((im) => getAbs(im.getAttribute('src') || ''))
                const videos = Array.from(
                  el.querySelectorAll('video, source[src], a[href$=".mp4"], a[href$=".m3u8"]')
                )
                  .slice(0, 10)
                  .map((v) => getAbs(v.getAttribute('src') || v.getAttribute('href') || ''))
                const attrs = (() => {
                  const out = {}
                  if (el.attributes) {
                    for (const at of Array.from(el.attributes).slice(0, 20)) {
                      if (at.value && at.value.length < 500) out[at.name] = at.value
                    }
                  }
                  return out
                })()
                const dataAttrs = (() => {
                  const out = {}
                  if (el.attributes) {
                    for (const at of Array.from(el.attributes)) {
                      if (at.name.startsWith('data-') && at.value && at.value.length < 500)
                        out[at.name] = at.value
                    }
                  }
                  return out
                })()
                const fullHtml = el.outerHTML || ''
                const html = fullHtml.length > 2000 ? fullHtml.slice(0, 2000) + '…' : fullHtml
                const text = (el.textContent || '').trim().replace(/\s+/g, ' ').slice(0, 1000)
                return {
                  tag,
                  text,
                  link: firstLink,
                  images,
                  videos,
                  attrs,
                  dataAttrs,
                  html,
                  fullHtml
                }
              })
            } catch {
              return []
            }
          }, sel)
          const broad = /^(body|html|main|article|section|div)$/i.test(sel.trim()) || def.deep
          for (const baseItem of domItems) {
            let scoped = {}
            if (broad || baseItem.tag === 'body' || baseItem.tag === 'main') {
              scoped = scopedFullExtraction(baseItem.fullHtml || baseItem.html || '', target)
            }
            results.push({ ...baseItem, ...scoped, label: def.label, selector: sel, page: pg })
          }
          sendCustomProgress(`Page ${pg} · ${def.label}: ${domItems.length}`)
        } catch (e) {
          sendCustomProgress(`Selector failed: ${def.label}`)
        }
      }
      if (pg === 1 && results.length === 0) {
        sendCustomProgress('No selectors matched on first page — aborting (CSS not present).')
        break
      }
      if (pagination?.mode === 'next' && pagination.nextSelector && pg < maxPages) {
        const hasNext = await page.$(pagination.nextSelector)
        if (!hasNext) break
        await Promise.all([
          page.click(pagination.nextSelector).catch(() => { }),
          page.waitForLoadState('domcontentloaded').catch(() => { })
        ])
      } else if (!['param', 'append', 'next'].includes(pagination?.mode)) {
        break
      }
    }
    await browser.close()
    return results
  }

  ipcMain.handle('custom-scrape:start', async (_e, payload) => {
    try {
      if (currentCustomScrape.active) throw new Error('Custom scrape already running')
      const {
        url,
        selectors = [],
        engine = 'playwright',
        maxPages = 1,
        pagination = {},
        options = {}
      } = payload || {}
      if (!url || !selectors.length) throw new Error('Missing url or selectors')
      const controller = new AbortController()
      currentCustomScrape = { active: true, controller, cleanup: null }
      sendCustomProgress(`Custom scrape start (${engine})`)
      let items = []
      if (engine === 'cheerio') {
        items = await customExtractOnCheerio(url, {
          selectors,
          userAgent: options.userAgent,
          cookies: options.cookies,
          abortSignal: controller.signal,
          waitAfterLoadMs: options.waitAfterLoadMs
        })
      } else {
        items = await customExtractWithPlaywright(url, {
          selectors,
          maxPages,
          pagination,
          userAgent: options.userAgent,
          cookies: options.cookies,
          infiniteScroll: options.infiniteScroll,
          scrollTimeoutMs: options.scrollTimeoutMs,
          maxScrolls: options.maxScrolls,
          waitAfterLoadMs: options.waitAfterLoadMs,
          abortSignal: controller.signal
        })
      }
      const result = {
        text: [],
        images: [],
        videos: [],
        audio: [],
        hls: [],
        documents: [],
        archives: [],
        links: [],
        custom: items
      }
      broadcastCustomResult(result)
      sendCustomProgress('Custom scrape completed')
    } catch (e) {
      log.error(e)
      broadcastCustomError(e?.message || String(e))
    } finally {
      currentCustomScrape = { active: false, controller: null, cleanup: null }
    }
  })
  ipcMain.handle('custom-scrape:stop', async () => {
    try {
      if (!currentCustomScrape.active) return false
      currentCustomScrape.controller?.abort()
      broadcastCustomError('Custom scrape canceled')
      return true
    } finally {
      currentCustomScrape = { active: false, controller: null, cleanup: null }
    }
  })

  let pickerActive = false
  const buildSelector = (el) => {
    if (!el || !el.tagName) return ''
    const parts = []
    let node = el
    let depth = 0
    while (node && node.tagName && depth < 6) {
      let sel = node.tagName.toLowerCase()
      if (node.id) {
        sel += '#' + node.id.replace(/[^a-zA-Z0-9_-]/g, '')
        parts.unshift(sel)
        break
      }
      if (node.classList && node.classList.length) {
        const cls = [...node.classList]
          .slice(0, 3)
          .map((c) => c.replace(/[^a-zA-Z0-9_-]/g, ''))
          .filter(Boolean)
          .join('.')
        if (cls) sel += '.' + cls
      }
      const parent = node.parentElement
      if (parent) {
        const same = [...parent.children].filter((ch) => ch.tagName === node.tagName)
        if (same.length > 1) {
          const idx = same.indexOf(node) + 1
          sel += `:nth-of-type(${idx})`
        }
      }
      parts.unshift(sel)
      node = node.parentElement
      depth++
    }
    return parts.join(' > ')
  }

  const injectPicker = () => {
    if (!mainWindow) return
    const contents = mainWindow.webContents
    if (!contents) return
    contents.send(
      'log:line',
      '[Picker] Activating element picker in webview (renderer will inject).'
    )
    contents.executeJavaScript(`(function(){
      if(window.__elemPickerActive) return; window.__elemPickerActive=true;
      const style=document.createElement('style'); style.id='__picker_style'; style.textContent='.__picker_hover__{outline:2px solid #10b981 !important; cursor: crosshair !important;}'; document.head.appendChild(style);
      function buildSelector(el){ if(!el||!el.tagName) return ''; if(el.id) return '#'+el.id.replace(/[^a-zA-Z0-9_-]/g,''); if(el.classList && el.classList.length){ const c=[...el.classList].filter(x=>x!=='__picker_hover__')[0]; if(c) return '.'+c.replace(/[^a-zA-Z0-9_-]/g,''); } const parts=[]; let node=el; let depth=0; while(node && node.tagName && depth<4){ let seg=node.tagName.toLowerCase(); if(node.id){ seg+='#'+node.id.replace(/[^a-zA-Z0-9_-]/g,''); parts.unshift(seg); break;} const mc=[...node.classList||[]].filter(x=>x!=='__picker_hover__')[0]; if(mc) seg+='.'+mc.replace(/[^a-zA-Z0-9_-]/g,''); const parent=node.parentElement; if(parent){ const same=[...parent.children].filter(ch=>ch.tagName===node.tagName); if(same.length>1){ seg+=':nth-of-type('+(same.indexOf(node)+1)+')'; } } parts.unshift(seg); node=node.parentElement; depth++; } return parts.join(' > '); }
      function over(e){ if(window.__pickerLast && window.__pickerLast!==e.target) window.__pickerLast.classList.remove('__picker_hover__'); window.__pickerLast=e.target; e.target.classList.add('__picker_hover__'); }
      function click(e){ e.preventDefault(); e.stopPropagation(); const selector=buildSelector(e.target); window.postMessage({ __PICKER_SELECTOR: selector }, '*'); deactivate(); }
      function deactivate(){ document.removeEventListener('mouseover', over, true); document.removeEventListener('click', click, true); window.__elemPickerActive=false; if(window.__pickerLast) window.__pickerLast.classList.remove('__picker_hover__'); const st=document.getElementById('__picker_style'); st&&st.remove(); }
      document.addEventListener('mouseover', over, true); document.addEventListener('click', click, true); window.__deactivatePicker = deactivate; })();`)
  }

  ipcMain.handle('picker:start', () => {
    pickerActive = true
    injectPicker()
    return true
  })
  ipcMain.handle('picker:stop', () => {
    pickerActive = false
    try {
      mainWindow.webContents.executeJavaScript(
        `window.__deactivatePicker && window.__deactivatePicker();`
      )
    } catch { }
    return true
  })

  ipcMain.on('picker:selector', (_e, selector) => {
    try {
      mainWindow.webContents.send('picker:selector', selector)
    } catch { }
  })

  createWindow()

  app.on('activate', function () {
    if (BrowserWindow.getAllWindows().length === 0) createWindow()
  })
})

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit()
  }
})

async function downloadToFile(url, filePath) {
  const res = await axios.get(url, { responseType: 'stream' })
  await new Promise((resolve, reject) => {
    const ws = fs.createWriteStream(filePath)
    res.data.pipe(ws)
    ws.on('finish', resolve)
    ws.on('error', reject)
  })
}

function extractByCheerio($, url) {
  const abs = (u) => {
    try {
      return new URL(u, url).toString()
    } catch {
      return u
    }
  }
  const onlyHttp = (u) => /^https?:\/\//i.test(u)
  const uniq = (arr) => Array.from(new Set(arr.filter(Boolean)))
  const fromSrcset = (val) => {
    if (!val) return []
    return val
      .split(',')
      .map((s) => s.trim().split(/\s+/)[0])
      .filter(Boolean)
  }

  const text = $('p, h1, h2, h3, h4, h5, h6, li')
    .map((_, el) => $(el).text().trim())
    .get()
    .filter(Boolean)

  let images = []
  images.push(
    ...$('img')
      .map((_, el) => {
        const $el = $(el)
        return (
          abs($el.attr('src')) ||
          abs($el.attr('data-src')) ||
          abs($el.attr('data-original')) ||
          abs($el.attr('data-lazy') || $el.attr('data-lazy-src')) ||
          null
        )
      })
      .get()
  )

  $('img[srcset], source[srcset]').each((_, el) => {
    const set = fromSrcset($(el).attr('srcset'))
    images.push(...set.map(abs))
  })

  images.push(
    ...$('picture source[src]')
      .map((_, el) => abs($(el).attr('src')))
      .get()
  )

  images.push(
    ...$('meta[property="og:image"], meta[name="twitter:image"], meta[name="twitter:image:src"]')
      .map((_, el) => abs($(el).attr('content')))
      .get()
  )

  images.push(
    ...$('link[rel="preload"][as="image"][href]')
      .map((_, el) => abs($(el).attr('href')))
      .get()
  )

  $('[style]').each((_, el) => {
    const s = String($(el).attr('style') || '')
    const m = s.match(/url\(("|'|)(.*?)\1\)/gi) || []
    for (const part of m) {
      const mm = /url\((?:"|'|)(.*?)(?:"|'|)\)/i.exec(part)
      const u = mm && mm[1]
      if (u) images.push(abs(u))
    }
  })

  $('noscript').each((_, el) => {
    try {
      const h = $(el).html() || ''
      const $$ = cheerio.load(h)
      $$('img[src], source[src], img[data-src]').each((__, e2) => {
        const $e2 = $$(e2)
        images.push(abs($e2.attr('src') || $e2.attr('data-src')))
      })
    } catch { }
  })
  images = uniq(images).filter(onlyHttp)

  let videos = []
  videos.push(
    ...$('video[src], video source[src], source[type^="video/"][src]')
      .map((_, el) => abs($(el).attr('src')))
      .get()
  )

  videos.push(
    ...$('a[href]')
      .map((_, el) => abs($(el).attr('href')))
      .get()
      .filter((u) => /(\.mp4|\.webm|\.mkv|\.mov|\.m4v)(\?|$)/i.test(u))
  )
  videos = uniq(videos).filter(onlyHttp)

  let audio = []
  audio.push(
    ...$('audio[src], audio source[src], source[type^="audio/"][src]')
      .map((_, el) => abs($(el).attr('src')))
      .get()
  )
  audio.push(
    ...$('a[href]')
      .map((_, el) => abs($(el).attr('href')))
      .get()
      .filter((u) => /(\.mp3|\.wav|\.ogg|\.m4a|\.aac)(\?|$)/i.test(u))
  )
  audio = uniq(audio).filter(onlyHttp)

  const links = uniq(
    $('a[href], a[data-href]')
      .map((_, el) => abs($(el).attr('href') || $(el).attr('data-href')))
      .get()
  )

  let hls = links.filter((u) => /\.m3u8(\?|$)/i.test(u))
  try {
    const html = $.html() || ''
    const r = html.match(/https?:[^'"\s>]+?\.m3u8[^'"\s<>]*/gi) || []
    hls.push(...r)
  } catch { }
  hls = uniq(hls).filter(onlyHttp)

  let documents = links.filter((u) => /(\.pdf|\.docx?|\.xlsx?|\.pptx?|\.txt)(\?|$)/i.test(u))
  let archives = links.filter((u) => /(\.zip|\.rar|\.7z|\.tar\.gz|\.tgz)(\?|$)/i.test(u))
  documents = uniq(documents).filter(onlyHttp)
  archives = uniq(archives).filter(onlyHttp)

  return { text, images, videos, audio, hls, documents, archives, links }
}

function extractCustomElements($, baseUrl, selector) {
  if (!selector || !selector.trim()) return []
  let items = []
  try {
    $(selector).each((_, el) => {
      try {
        const $el = $(el)

        const tag = el.tagName?.toLowerCase?.() || el.name || 'div'
        const text = $el.text().trim().replace(/\s+/g, ' ').slice(0, 1000)

        let link = ''
        const a = $el.find('a[href]').first()
        if (a && a.attr('href')) {
          try {
            link = new URL(a.attr('href'), baseUrl).toString()
          } catch {
            link = a.attr('href')
          }
        }

        const images = $el
          .find('img[src]')
          .map((i, im) => {
            const src = $(im).attr('src')
            try {
              return new URL(src, baseUrl).toString()
            } catch {
              return src
            }
          })
          .get()
          .filter(Boolean)
          .slice(0, 10)

        const videos = $el
          .find('video, source[src], a[href$=".mp4"], a[href$=".m3u8"]')
          .map((i, v) => {
            let src = $(v).attr('src') || $(v).attr('href') || ''
            if (!src) return null
            try {
              src = new URL(src, baseUrl).toString()
            } catch { }
            return src
          })
          .get()
          .filter(Boolean)
          .slice(0, 10)

        const dataAttrs = {}
        try {
          const attribsFull = el.attribs || {}
          const keys = Object.keys(attribsFull)
            .filter((k) => k.startsWith('data-'))
            .slice(0, 30)
          for (const k of keys) {
            const v = attribsFull[k]
            if (v != null && String(v).length < 500) dataAttrs[k] = v
          }
        } catch { }

        const attrs = {}
        try {
          const attribs = el.attribs || {}
          const names = Object.keys(attribs)
          for (const n of names.slice(0, 20)) {
            const v = attribs[n]
            if (v != null && String(v).length < 500) attrs[n] = v
          }
        } catch { }

        const fullHtml = $.html($el) || ''
        let html = fullHtml
        if (html && html.length > 2000) html = html.slice(0, 2000) + '…'
        items.push({ tag, text, link, images, videos, attrs, dataAttrs, html, fullHtml })
      } catch { }
    })
  } catch { }
  return items
}

function buildCustomDefs(options) {
  try {
    if (Array.isArray(options?.customSelectors) && options.customSelectors.length) {
      const used = new Set()
      return options.customSelectors
        .filter((c) => c && c.selector && c.enabled !== false)
        .map((c, i) => {
          let label = c.label?.trim() || `custom_${i + 1}`
          if (used.has(label)) label = `${label}_${i + 1}`
          used.add(label)
          let sel = c.selector.trim()

          if (/^[A-Za-z0-9_-]+$/.test(sel) && !/[#.>:\[\s]/.test(sel)) {
            sel = '.' + sel
          }
          return { label, selector: sel, deep: !!c.deep }
        })
    }
    if (options?.selectors?.custom) {
      let sel = options.selectors.custom.trim()
      if (/^[A-Za-z0-9_-]+$/.test(sel) && !/[#.>:\[\s]/.test(sel)) sel = '.' + sel
      return [
        {
          label: options.selectors.customLabel || 'custom',
          selector: sel,
          deep: !!options.selectors.customDeep
        }
      ]
    }
  } catch { }
  return []
}

function scopedFullExtraction(html, baseUrl) {
  try {
    const $ = cheerio.load(html)
    const { text, images, videos, audio, hls, documents, archives, links } = extractByCheerio(
      $,
      baseUrl
    )
    return { text, images, videos, audio, hls, documents, archives, links }
  } catch {
    return {
      text: [],
      images: [],
      videos: [],
      audio: [],
      hls: [],
      documents: [],
      archives: [],
      links: []
    }
  }
}

async function scrapeWithCheerio(url, options = {}, progress) {
  if (options.infiniteScroll || options.maxScrolls > 0 || options.pagination) {
    progress?.(
      'Note: infinite scroll, maxScrolls, and click-based pagination do not apply to Cheerio. Use Puppeteer/Playwright for those behaviors.'
    )
  }
  const headers = {}
  headers['User-Agent'] = options.userAgent || DEFAULT_UA
  const u = new URL(url)
  const cookie = buildCookieHeader(options.cookies || [], u.hostname)
  if (cookie) headers['Cookie'] = cookie
  const res = await axios.get(url, { headers, signal: options.abortSignal })
  let $ = cheerio.load(res.data)
  let result = extractByCheerio($, url)
  const defs = buildCustomDefs(options)
  if (defs.length) {
    result.custom = []
    for (const def of defs) {
      try {
        const items = extractCustomElements($, url, def.selector)
        result.custom.push(
          ...items.map((it) => ({ ...it, label: def.label, selector: def.selector }))
        )
        progress?.(`Custom[${def.label}] matched ${items.length} elements`)
      } catch { }
    }
  }
  progress?.('Cheerio: extracted initial content')
  return result
}

async function scrapeWithCrawlee(startUrl, options = {}, progress) {
  const { CheerioCrawler, PlaywrightCrawler } = crawleeLib
  const usePlaywright =
    !!options.infiniteScroll || !!options.maxScrolls || options.usePlaywrightCrawler
  const maxPages = Math.max(1, Number(options.maxPages) || 3)

  progress?.(
    `Crawlee will crawl up to ${maxPages} linked pages within the same domain. For pagination (page 1, 2, 3...), use Puppeteer or Playwright engines instead.`
  )

  const baseHeaders = {
    'User-Agent': options.userAgent || pickUA(),
    'Accept-Language': options.acceptLanguage || 'en-US,en;q=0.9'
  }
  try {
    const u = new URL(startUrl)
    const cookie = buildCookieHeader(options.cookies || [], u.hostname)
    if (cookie) baseHeaders['Cookie'] = cookie
  } catch { }

  const caps = {
    text: new Set(),
    images: new Set(),
    videos: new Set(),
    audio: new Set(),
    hls: new Set(),
    documents: new Set(),
    archives: new Set(),
    links: new Set(),
    custom: []
  }
  const defs = buildCustomDefs(options)
  let processed = 0

  const requestHandlerCommon = async ({ request, $ }) => {
    if (!$) return
    const r = extractByCheerio($, request.url)
    r.text.forEach((v) => caps.text.add(v))
    r.images.forEach((v) => caps.images.add(v))
    r.videos.forEach((v) => caps.videos.add(v))
    r.audio.forEach((v) => caps.audio.add(v))
    r.hls.forEach((v) => caps.hls.add(v))
    r.documents.forEach((v) => caps.documents.add(v))
    r.archives.forEach((v) => caps.archives.add(v))
    r.links.forEach((v) => caps.links.add(v))

    if (defs.length) {
      for (const def of defs) {
        try {
          const items = extractCustomElements($, request.url, def.selector)
          caps.custom.push(
            ...items.map((it) => ({
              ...it,
              label: def.label,
              selector: def.selector,
              page: processed
            }))
          )
          progress?.(`Custom[${def.label}] matched ${items.length} on ${request.url}`)
        } catch { }
      }
    }
  }

  const crawler = usePlaywright
    ? new PlaywrightCrawler({
      maxRequestsPerCrawl: maxPages,
      maxRequestRetries: 2,
      requestHandlerTimeoutSecs: 90,
      navigationTimeoutSecs: 60,
      launchContext: {
        launchOptions: { headless: true }
      },
      async requestHandler({ request, page, enqueueLinks, response }) {
        if (options.abortSignal?.aborted) throw new Error('AbortError')
        processed++
        const ua = options.userAgent || pickUA()
        await page.setExtraHTTPHeaders({
          'User-Agent': ua,
          'Accept-Language': baseHeaders['Accept-Language']
        })
        progress?.(`Crawlee (Playwright) ${processed}/${maxPages}: ${request.url}`)
        await page
          .goto(request.url, { waitUntil: 'domcontentloaded', timeout: 60000 })
          .catch(() => { })
        if (options.infiniteScroll || options.maxScrolls) {
          const scrolls = Math.min(options.maxScrolls || 10, 30)
          for (let i = 0; i < scrolls; i++) {
            if (options.abortSignal?.aborted) throw new Error('AbortError')
            await page.evaluate(() =>
              window.scrollTo({ top: document.body.scrollHeight, behavior: 'auto' })
            )
            await sleep(options.scrollTimeoutMs || 800)
          }
        }
        if (options.waitAfterLoadMs) await sleep(options.waitAfterLoadMs)
        const html = await page.content()
        const $ = cheerio.load(html)
        await requestHandlerCommon({ request, $ })

        try {
          enqueueLinks({
            strategy: 'same-domain',
            forefront: false,
            maxRequestsPerCrawl: maxPages
          })
        } catch { }
        await sleep(300 + Math.random() * 900)
      }
    })
    : new CheerioCrawler({
      maxRequestsPerCrawl: maxPages,
      maxRequestRetries: 2,
      additionalMimeTypes: ['text/html', 'application/xhtml+xml'],
      requestHandlerTimeoutSecs: 60,
      ignoreRobotsTxt: false,
      preNavigationHooks: [
        async ({ request }) => {
          request.headers = { ...baseHeaders, 'User-Agent': options.userAgent || pickUA() }
        }
      ],
      requestHandler: async ({ request, $, enqueueLinks }) => {
        if (options.abortSignal?.aborted) throw new Error('AbortError')
        processed++
        progress?.(`Crawlee ${processed}/${maxPages}: ${request.url}`)
        await requestHandlerCommon({ request, $ })
        try {
          enqueueLinks({
            strategy: 'same-domain',
            forefront: false,
            maxRequestsPerCrawl: maxPages
          })
        } catch { }
        await sleep(200 + Math.random() * 600)
      }
    })

  if (options.abortSignal) {
    const onAbort = () => {
      try {
        crawler.autoscaledPool?.abort?.()
      } catch { }
    }
    options.abortSignal.addEventListener('abort', onAbort, { once: true })
  }

  await crawler.run([{ url: startUrl, headers: baseHeaders }])

  return {
    text: Array.from(caps.text),
    images: Array.from(caps.images),
    videos: Array.from(caps.videos),
    audio: Array.from(caps.audio),
    hls: Array.from(caps.hls),
    documents: Array.from(caps.documents),
    archives: Array.from(caps.archives),
    links: Array.from(caps.links),
    custom: caps.custom
  }
}

async function scrapeWithCheerioCrawl(startUrl, options = {}, progress) {
  if (options.infiniteScroll || options.maxScrolls > 0) {
    progress?.(
      'Note: infinite scroll and maxScrolls do not apply to Cheerio crawl. It fetches static HTML only.'
    )
  }
  const maxPages = Math.max(1, Number(options.maxPages) || 10)
  const start = new URL(startUrl)
  const origin = start.origin
  const normalize = (u, base) => {
    try {
      return new URL(u, base).toString()
    } catch {
      return null
    }
  }
  const visited = new Set()
  const queue = [startUrl]
  const caps = {
    text: new Set(),
    images: new Set(),
    videos: new Set(),
    audio: new Set(),
    hls: new Set(),
    documents: new Set(),
    archives: new Set(),
    links: new Set(),
    custom: []
  }
  let processed = 0
  while (queue.length && processed < maxPages) {
    if (options.abortSignal?.aborted) throw new Error('AbortError')
    const url = queue.shift()
    let u
    try {
      u = new URL(url)
      u.hash = ''
    } catch {
      continue
    }
    const key = u.toString()
    if (visited.has(key)) continue
    visited.add(key)
    processed++
    progress?.(`Crawl ${processed}/${maxPages}: ${key}`)
    try {
      const headers = {}
      headers['User-Agent'] = options.userAgent || DEFAULT_UA
      headers['Accept-Language'] = options.acceptLanguage || 'en-US,en;q=0.9'
      const cookie = buildCookieHeader(options.cookies || [], u.hostname)
      if (cookie) headers['Cookie'] = cookie
      const res = await axios.get(key, {
        headers,
        timeout: 30000,
        maxRedirects: 5,
        signal: options.abortSignal
      })
      const ct = String(res.headers['content-type'] || '').toLowerCase()
      if (!/text\/html|application\/xhtml\+xml/.test(ct) && typeof res.data !== 'string') {
        continue
      }
      const $ = cheerio.load(res.data)
      const r = extractByCheerio($, key)
      r.text.forEach((v) => caps.text.add(v))
      r.images.forEach((v) => caps.images.add(v))
      r.videos.forEach((v) => caps.videos.add(v))
      r.audio.forEach((v) => caps.audio.add(v))
      r.hls.forEach((v) => caps.hls.add(v))
      r.documents.forEach((v) => caps.documents.add(v))
      r.archives.forEach((v) => caps.archives.add(v))
      r.links?.forEach((v) => caps.links.add(v))
      const defs = buildCustomDefs(options)
      if (defs.length) {
        for (const def of defs) {
          try {
            const customItems = extractCustomElements($, key, def.selector)
            if (customItems?.length)
              caps.custom.push(
                ...customItems.map((it) => ({ ...it, label: def.label, selector: def.selector }))
              )
          } catch { }
        }
      }
      let enqueued = false
      const pushIfOk = (absUrl) => {
        if (!absUrl) return false
        try {
          const nu = new URL(absUrl)
          nu.hash = ''
          const s = nu.toString()
          if (!s.startsWith(origin)) return false
          if (!visited.has(s) && !queue.includes(s) && visited.size + queue.length < maxPages) {
            queue.push(s)
            return true
          }
        } catch { }
        return false
      }
      if (options.pagination && options.nextSelector) {
        const cand =
          $(options.nextSelector).attr('href') || $(options.nextSelector).attr('data-href')
        const nextAbs = normalize(cand, key)
        enqueued = pushIfOk(nextAbs)
        if (enqueued) progress?.(`Queued next page via selector: ${nextAbs}`)
      } else {
        const relNext = $('a[rel="next"]').attr('href')
        const nextAbs = normalize(relNext, key)
        if (nextAbs) enqueued = pushIfOk(nextAbs)
        if (enqueued) progress?.(`Queued next page via rel=next: ${nextAbs}`)
      }

      if (!enqueued) {
        $('a[href]').each((_, el) => {
          const href = $(el).attr('href')
          const abs = normalize(href, key)
          pushIfOk(abs)
        })
      }
      if (options.waitAfterLoadMs) {
        const chunk = Math.min(500, options.waitAfterLoadMs)
        let waited = 0
        while (waited < options.waitAfterLoadMs) {
          if (options.abortSignal?.aborted) throw new Error('AbortError')
          await sleep(chunk)
          waited += chunk
        }
      }
    } catch (e) {
      log.error(e)
    }
  }
  progress?.(`Crawl completed: visited ${visited.size} pages`)
  return {
    text: Array.from(caps.text),
    images: Array.from(caps.images),
    videos: Array.from(caps.videos),
    audio: Array.from(caps.audio),
    hls: Array.from(caps.hls),
    documents: Array.from(caps.documents),
    archives: Array.from(caps.archives),
    links: Array.from(caps.links),
    custom: caps.custom
  }
}

async function autoScroll(
  page,
  { maxScrolls = 20, scrollTimeoutMs = 800, abortSignal } = {},
  progress
) {
  for (let i = 0; i < maxScrolls; i++) {
    if (abortSignal?.aborted) throw new Error('AbortError')
    await page.evaluate(() =>
      window.scrollTo({ top: document.body.scrollHeight, behavior: 'smooth' })
    )
    await sleep(scrollTimeoutMs)
    progress?.(`Scrolled ${i + 1}/${maxScrolls}`)
  }
}

async function scrapeWithPuppeteer(url, options = {}, progress) {
  const browser = options.__browser || (await puppeteer.launch({ headless: 'new' }))
  const shouldClose = !options.__browser
  const page = await browser.newPage()
  const captured = {
    images: new Set(),
    videos: new Set(),
    audio: new Set(),
    hls: new Set(),
    documents: new Set(),
    archives: new Set()
  }
  if (Array.isArray(options.cookies) && options.cookies.length) {
    await page.setCookie(...options.cookies)
  }
  if (options.userAgent) await page.setUserAgent(options.userAgent)
  await page.setRequestInterception(true)
  page.on('request', (req) => {
    try {
      const u = req.url()
      if (/\.(png|jpe?g|gif|webp|svg)(\?|$)/i.test(u)) captured.images.add(u)
      if (/\.(mp4|webm|mkv|mov|m4v)(\?|$)/i.test(u)) captured.videos.add(u)
      if (/\.(mp3|wav|ogg|m4a|aac)(\?|$)/i.test(u)) captured.audio.add(u)
      if (/\.m3u8(\?|$)/i.test(u)) captured.hls.add(u)
      if (/(\.pdf|\.docx?|\.xlsx?|\.pptx?|\.txt)(\?|$)/i.test(u)) captured.documents.add(u)
      if (/(\.zip|\.rar|\.7z|\.tar\.gz|\.tgz)(\?|$)/i.test(u)) captured.archives.add(u)
    } catch { }
    try {
      req.continue()
    } catch { }
  })

  await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 60000 }).catch(() => { })
  if (options.infiniteScroll) await autoScroll(page, options, progress)
  if (options.waitAfterLoadMs) await sleep(options.waitAfterLoadMs)
  const html = await page.content()
  const $ = cheerio.load(html)
  const result = extractByCheerio($, url)
  result.images.push(...captured.images)
  const defs = buildCustomDefs(options)
  if (defs.length) {
    result.custom = []
    for (const def of defs) {
      try {
        const items = extractCustomElements($, url, def.selector)
        result.custom.push(
          ...items.map((it) => ({ ...it, label: def.label, selector: def.selector }))
        )
        progress?.(`Custom[${def.label}] matched ${items.length} elements`)
      } catch { }
    }
  }
  result.videos.push(...captured.videos)
  result.audio.push(...captured.audio)
  result.hls.push(...captured.hls)
  result.documents.push(...captured.documents)
  result.archives.push(...captured.archives)
  if (!Array.isArray(result.links)) result.links = []

  if (options.nextSelector && options.maxPages > 1) {
    let pageCount = 1
    while (pageCount < options.maxPages) {
      const hasNext = await page.$(options.nextSelector)
      if (!hasNext) break
      await Promise.all([
        page.click(options.nextSelector).catch(() => { }),
        page.waitForNavigation({ waitUntil: 'domcontentloaded', timeout: 45000 }).catch(() => { })
      ])
      if (options.infiniteScroll) await autoScroll(page, options, progress)
      if (options.waitAfterLoadMs) await sleep(options.waitAfterLoadMs)
      const html2 = await page.content()
      const $2 = cheerio.load(html2)
      const r2 = extractByCheerio($2, page.url())
      result.text.push(...r2.text)
      result.images.push(...r2.images)
      result.videos.push(...r2.videos)
      result.audio.push(...r2.audio)
      result.hls.push(...r2.hls)
      result.documents.push(...r2.documents)
      result.archives.push(...r2.archives)
      const defs2 = buildCustomDefs(options)
      if (defs2.length) {
        for (const def of defs2) {
          try {
            const more = extractCustomElements($2, page.url(), def.selector)
            if (!result.custom) result.custom = []
            result.custom.push(
              ...more.map((it) => ({ ...it, label: def.label, selector: def.selector }))
            )
          } catch { }
        }
      }
      pageCount++
      progress?.(`Paginated page ${pageCount}`)
    }
  }
  if (shouldClose) await browser.close()
  return result
}

async function scrapeWithPlaywright(url, options = {}, progress) {
  const browser = options.__browser || (await playwright.chromium.launch({ headless: true }))
  const shouldClose = !options.__browser
  const page = await browser.newPage()
  const captured = {
    images: new Set(),
    videos: new Set(),
    audio: new Set(),
    hls: new Set(),
    documents: new Set(),
    archives: new Set()
  }
  if (Array.isArray(options.cookies) && options.cookies.length) {
    await page.context().addCookies(
      options.cookies
        .map((c) => ({
          ...c,
          url: c.url || (c.domain ? `https://${c.domain.replace(/^\./, '')}` : undefined)
        }))
        .filter((c) => !!c.url)
    )
  }
  if (options.userAgent) await page.setExtraHTTPHeaders({ 'User-Agent': options.userAgent })
  page.on('request', (req) => {
    try {
      const u = req.url()
      if (/\.(png|jpe?g|gif|webp|svg)(\?|$)/i.test(u)) captured.images.add(u)
      if (/\.(mp4|webm|mkv|mov|m4v)(\?|$)/i.test(u)) captured.videos.add(u)
      if (/\.(mp3|wav|ogg|m4a|aac)(\?|$)/i.test(u)) captured.audio.add(u)
      if (/\.m3u8(\?|$)/i.test(u)) captured.hls.add(u)
      if (/(\.pdf|\.docx?|\.xlsx?|\.pptx?|\.txt)(\?|$)/i.test(u)) captured.documents.add(u)
      if (/(\.zip|\.rar|\.7z|\.tar\.gz|\.tgz)(\?|$)/i.test(u)) captured.archives.add(u)
    } catch { }
  })
  await page.goto(url, { waitUntil: 'networkidle' })
  if (options.infiniteScroll) await autoScroll(page, options, progress)
  if (options.waitAfterLoadMs) await sleep(options.waitAfterLoadMs)
  const html = await page.content()
  const $ = cheerio.load(html)
  const result = extractByCheerio($, url)
  const defsP = buildCustomDefs(options)
  if (defsP.length) {
    result.custom = []
    for (const def of defsP) {
      try {
        const items = extractCustomElements($, url, def.selector)
        result.custom.push(
          ...items.map((it) => ({ ...it, label: def.label, selector: def.selector }))
        )
        progress?.(`Custom[${def.label}] matched ${items.length} elements`)
      } catch { }
    }
  }
  result.images.push(...captured.images)
  result.videos.push(...captured.videos)
  result.audio.push(...captured.audio)
  result.hls.push(...captured.hls)
  result.documents.push(...captured.documents)
  result.archives.push(...captured.archives)
  if (!Array.isArray(result.links)) result.links = []

  if (options.nextSelector && options.maxPages > 1) {
    let pageCount = 1
    while (pageCount < options.maxPages) {
      const hasNext = await page.$(options.nextSelector)
      if (!hasNext) break
      await Promise.all([
        page.click(options.nextSelector).catch(() => { }),
        page.waitForLoadState('networkidle').catch(() => { })
      ])
      if (options.infiniteScroll) await autoScroll(page, options, progress)
      if (options.waitAfterLoadMs) await sleep(options.waitAfterLoadMs)
      const html2 = await page.content()
      const $2 = cheerio.load(html2)
      const r2 = extractByCheerio($2, page.url())
      result.text.push(...r2.text)
      result.images.push(...r2.images)
      result.videos.push(...r2.videos)
      result.audio.push(...r2.audio)
      result.hls.push(...r2.hls)
      result.documents.push(...r2.documents)
      result.archives.push(...r2.archives)
      const defs3 = buildCustomDefs(options)
      if (defs3.length) {
        for (const def of defs3) {
          try {
            const more = extractCustomElements($2, page.url(), def.selector)
            if (!result.custom) result.custom = []
            result.custom.push(
              ...more.map((it) => ({ ...it, label: def.label, selector: def.selector }))
            )
          } catch { }
        }
      }
      pageCount++
      progress?.(`Paginated page ${pageCount}`)
    }
  }
  if (shouldClose) await browser.close()
  return result
}
