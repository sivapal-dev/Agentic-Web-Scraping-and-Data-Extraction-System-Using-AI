import { useEffect, useMemo, useRef, useState } from 'react'
import CustomView from './components/CustomView'
import IconSearch from './assets/icons/search.svg'
import IconOpen from './assets/icons/open.svg'
import IconScrape from './assets/icons/scrape.svg'
import IconDownload from './assets/icons/download.svg'
import IconExport from './assets/icons/export.svg'
import Onboarding from './components/Onboarding'

const ENGINES = [
  { id: 'cheerio', label: 'Cheerio + Axios (fast, static)' },
  { id: 'cheerio-dynamic', label: 'Cheerio + Axios (dynamic crawl)' },
  { id: 'puppeteer', label: 'Puppeteer (dynamic)' },
  { id: 'playwright', label: 'Playwright (dynamic)' },
]

const TABS = ['text', 'images', 'videos', 'audio', 'hls', 'documents', 'archives', 'links']

function App() {

  const [address, setAddress] = useState('https://example.com')
  const [currentUrl, setCurrentUrl] = useState('https://example.com')
  const [engine, setEngine] = useState('cheerio')
  const [activeTab, setActiveTab] = useState('text')
  const [showCustomView, setShowCustomView] = useState(false)
  const [loading, setLoading] = useState(false)
  const [logLines, setLogLines] = useState([])
  const [progress, setProgress] = useState(null)
  const [results, setResults] = useState({
    text: [],
    images: [],
    videos: [],
    audio: [],
    hls: [],
    documents: [],
    archives: [],
    links: [],
    custom: []
  })
  const [options, setOptions] = useState({
    pagination: true,
    infiniteScroll: true,
    scrollTimeoutMs: 800,
    maxScrolls: 20,
    waitAfterLoadMs: 800,
    userAgent: '',
    nextSelector: '',
    maxPages: 1,
    selectors: {
      text: 'p, h1, h2, h3, h4, h5, h6, li',
      images: 'img[src]',
      videos: 'video source[src], video[src]',
      audio: 'audio source[src], audio[src]',
      custom: ''
    },
    customSelectors: [],
    cookies: []
  })
  const [findText, setFindText] = useState('')
  const [density, setDensity] = useState('cozy') // 'comfy' | 'cozy' | 'compact'
  const [theme, setTheme] = useState('system') // 'system' | 'light' | 'dark'
  const [paletteOpen, setPaletteOpen] = useState(false)
  const [paletteQuery, setPaletteQuery] = useState('')
  const [actionsOpen, setActionsOpen] = useState(false)
  const [hoverSelector, setHoverSelector] = useState('')
  const [showOnboarding, setShowOnboarding] = useState(true)
  const [telemetryConsent, setTelemetryConsent] = useState(false)
  const [settingsLoaded, setSettingsLoaded] = useState(false)
  const [onboardingNeverShow, setOnboardingNeverShow] = useState(false)

  const [previewOpen, setPreviewOpen] = useState(false)
  const [previewType, setPreviewType] = useState(null)
  const [previewUrl, setPreviewUrl] = useState('')
  const [fitToScreen, setFitToScreen] = useState(true)
  const [zoom, setZoom] = useState(1)
  const [findStats, setFindStats] = useState({ matches: 0, active: false, viaFallback: false })
  const [activeMatch, setActiveMatch] = useState(0)
  const [caseSensitive, setCaseSensitive] = useState(false)
  const [regexMode, setRegexMode] = useState(false)
  const [highlightAll, setHighlightAll] = useState(false)
  const [searchMemory, setSearchMemory] = useState({})
  const [history, setHistory] = useState([])
  const [historyOpen, setHistoryOpen] = useState(false)
  const [historyFilter, setHistoryFilter] = useState('')
  const sessionIdRef = useRef(Date.now().toString(36))
  const previewContainerRef = useRef(null)
  const videoRef = useRef(null)

  const webviewRef = useRef(null)
  const navLockRef = useRef(false)
  const findTermRef = useRef('')
  const marksStyleInjectedRef = useRef(false)


  useEffect(() => {
    (async () => { try { await window.api.historyInit() } catch { } })()
    const wv = webviewRef.current
    if (!wv) return
    const onDidNavigate = (e) => setCurrentUrl(e.url || wv.getURL?.() || currentUrl)
    const onDidNavigateInPage = (e) => setCurrentUrl(e.url || wv.getURL?.() || currentUrl)
    const onDomReady = () => {
      try { const u = wv.getURL?.(); if (u) setCurrentUrl(u) } catch { }
    }
    const onDidFailLoad = (e) => {
      try { setLogLines(l => [...l.slice(-300), `Webview load fail ${e.errorCode} ${e.errorDescription || ''}`]) } catch { }
    }
    try {
      wv.addEventListener('did-navigate', onDidNavigate)
      wv.addEventListener('did-navigate-in-page', onDidNavigateInPage)
      wv.addEventListener('dom-ready', onDomReady)
      wv.addEventListener('did-fail-load', onDidFailLoad)
    } catch { }
    return () => {
      try {
        wv.removeEventListener('did-navigate', onDidNavigate)
        wv.removeEventListener('did-navigate-in-page', onDidNavigateInPage)
        wv.removeEventListener('dom-ready', onDomReady)
        wv.removeEventListener('did-fail-load', onDidFailLoad)
      } catch { }
    }
  }, [currentUrl])

  useEffect(() => {
    const applyTheme = () => {
      const root = document.documentElement
      const prefersDark = window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches
      const mode = theme === 'system' ? (prefersDark ? 'dark' : 'light') : theme
      if (mode === 'dark') {
        root.style.setProperty('color-scheme', 'dark')
        root.classList.add('theme-dark')
        root.classList.remove('theme-light')
      } else {
        root.style.setProperty('color-scheme', 'light')
        root.classList.add('theme-light')
        root.classList.remove('theme-dark')
      }
    }
    applyTheme()
    const listener = (e) => theme === 'system' && applyTheme()
    window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').addEventListener?.('change', listener)
    return () => {
      window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').removeEventListener?.('change', listener)
    }
  }, [theme])

  useEffect(() => {

    if (window.location.hash.includes('/custom')) {
      setShowCustomView(true)
    }
    const offProgress = window.api.onScrapeProgress((evt) => {
      setProgress(evt)
      if (evt?.message) setLogLines((l) => [...l.slice(-300), `[${new Date().toLocaleTimeString()}] ${evt.message}`])
    })
    const offLog = window.api.onLog((line) => setLogLines((l) => [...l.slice(-300), line]))
    const offResult = window.api.onScrapeResult((payload) => {
      setResults(payload)
      setLoading(false)
    })
    const offError = window.api.onScrapeError((err) => {
      setLoading(false)
      setLogLines((l) => [...l, `Error: ${err?.message || err}`])
    })
    return () => {
      offProgress?.()
      offLog?.()
      offResult?.()
      offError?.()
    }
  }, [])

  useEffect(() => {
    const onKey = (e) => {
      const ctrl = e.ctrlKey || e.metaKey
      const key = e.key.toLowerCase()
      if (ctrl && key === 'l') {
        e.preventDefault()
        document.getElementById('url-input')?.focus()
      } else if (!ctrl && key === 'f') {
        e.preventDefault()
        document.getElementById('find-input')?.focus()
      } else if (ctrl && key === 's') { // export JSON quick
        e.preventDefault()
        exportJSON()
      } else if (ctrl && e.shiftKey && key === 'p') { // command palette
        e.preventDefault()
        setPaletteOpen(true)
        setTimeout(() => document.getElementById('palette-input')?.focus(), 0)
      } else if (ctrl && key === 'h') { // toggle history
        e.preventDefault()
        setHistoryOpen(o => !o)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [results])

  // Persisted settings load on mount + history fetch (SQLite)
  useEffect(() => {
    ; (async () => {
      try {
        const saved = await window.api.settingsGet()
        if (saved) {
          if (saved.url) { setAddress(saved.url); setCurrentUrl(saved.url) }
          if (saved.engine) setEngine(saved.engine)
          if (saved.density) setDensity(saved.density)
          else if (typeof saved.compact === 'boolean') setDensity(saved.compact ? 'compact' : 'cozy')
          if (saved.theme) setTheme(saved.theme)
          if (saved.options) setOptions(o => ({ ...o, ...saved.options, selectors: { ...o.selectors, ...(saved.options.selectors || {}) } }))
          if (typeof saved.showCustomView === 'boolean') setShowCustomView(saved.showCustomView)

          const legacyCompleted = saved.onboardingCompleted
          const neverShowFlag = saved.onboardingNeverShow
          if (typeof neverShowFlag === 'boolean') {
            setOnboardingNeverShow(neverShowFlag)
            setShowOnboarding(!neverShowFlag)
          } else if (typeof legacyCompleted === 'boolean') {

            setOnboardingNeverShow(false)
            setShowOnboarding(!legacyCompleted ? true : true)
            try { window.api.settingsSet({ onboardingNeverShow: false }) } catch { }
          } else {

            setOnboardingNeverShow(false)
            setShowOnboarding(true)
          }
          if (typeof saved.telemetryConsent === 'boolean') setTelemetryConsent(saved.telemetryConsent)
          if (saved.searchPrefs) {
            setCaseSensitive(!!saved.searchPrefs.caseSensitive)
            setRegexMode(!!saved.searchPrefs.regexMode)
            setHighlightAll(!!saved.searchPrefs.highlightAll)
          }
          if (saved.searchMemory && typeof saved.searchMemory === 'object') {
            setSearchMemory(saved.searchMemory)
          }
        }
        try {
          const dbHist = await window.api.historyList({ limit: 500 })
          if (Array.isArray(dbHist)) setHistory(dbHist)
        } catch { }
        setSettingsLoaded(true)
      } catch { /* ignore */ }
    })()
  }, [])

  // Persist settings on change (debounced)
  useEffect(() => {
    if (!settingsLoaded) return // avoid race: don't write defaults before load completes
    const t = setTimeout(() => {
      window.api.settingsSet({
        url: address,
        engine,
        density,
        theme,
        options,
        showCustomView,
        onboardingNeverShow,
        telemetryConsent,
        searchPrefs: { caseSensitive, regexMode, highlightAll },
        searchMemory
      })
    }, 300)
    return () => clearTimeout(t)
  }, [address, engine, density, theme, options, showCustomView, onboardingNeverShow, telemetryConsent, caseSensitive, regexMode, highlightAll, searchMemory, settingsLoaded])

  const addHistory = async (entry) => {
    try {
      const saved = await window.api.historyAdd({ ...entry, session: sessionIdRef.current })
      if (saved) setHistory(h => [saved, ...h].slice(0, 500))
    } catch { }
  }

  const startScrape = async () => {
    if (loading) return // guard against rapid double-click or overlapping triggers
    setLoading(true)
    setResults({ text: [], images: [], videos: [], audio: [], hls: [], documents: [], archives: [], links: [], custom: [] })
    addHistory({ type: 'scrape', summary: `Scrape (${engine})`, data: { url: currentUrl, engine } })
    await window.api.startScrape({ url: currentUrl, engine, options })
  }

  const navigate = () => {
    try {
      if (!webviewRef.current) return
      const normalize = (u) => {
        try { new URL(u); return u } catch { return /^\w+:\/\//.test(u) ? u : `https://${u}` }
      }
      const target = normalize(address.trim())
      setAddress(target)
      addHistory({ type: 'navigate', summary: 'Navigate', data: { url: target } })
      // If the URL didn't change, reload the webview explicitly
      const wv = webviewRef.current
      const currentSrc = wv.getAttribute('src')
      if (currentSrc === target) {
        try { wv.reload(); } catch { }
        setCurrentUrl(target)
        return
      }
      if (navLockRef.current) return
      navLockRef.current = true
      if (typeof wv.loadURL === 'function') wv.loadURL(target)
      else wv.setAttribute('src', target)
      setTimeout(() => { navLockRef.current = false }, 250)
      setCurrentUrl(target)
    } catch (e) {
      // ignore
    }
  }

  const findInPage = () => {
    try {
      const wv = webviewRef.current
      if (!wv) return
      const term = findText.trim()
      if (!term) {
        // Clear previous selection if any
        wv.stopFindInPage?.('clearSelection')
        setFindStats({ matches: 0, active: false, viaFallback: false })
        findTermRef.current = ''
        return
      }
      findTermRef.current = term
      const run = () => {
        if (highlightAll) {
          highlightAllMarks(wv, term)
        } else if (typeof wv.findInPage === 'function') {
          try {
            setFindStats(s => ({ ...s, active: true, viaFallback: false }))
            wv.findInPage(term, { forward: true, findNext: false, matchCase: caseSensitive })
          } catch { fallbackHighlight(wv, term) }
        } else fallbackHighlight(wv, term)
        rememberSearch(term)
      }
      ensureReady(wv, run)
    } catch { }
  }
  const findNext = () => {
    try {
      const wv = webviewRef.current
      if (!wv) return
      const term = findText.trim()
      if (!term) return
      const run = () => {
        if (highlightAll) moveActiveMark(wv, term, 1)
        else if (typeof wv.findInPage === 'function') {
          try { wv.findInPage(term, { forward: true, findNext: true, matchCase: caseSensitive }) } catch { fallbackHighlight(wv, term) }
        } else fallbackHighlight(wv, term)
      }
      ensureReady(wv, run)
    } catch { }
  }
  const findPrev = () => {
    try {
      const wv = webviewRef.current
      if (!wv) return
      const term = findText.trim()
      if (!term) return
      const run = () => {
        if (highlightAll) moveActiveMark(wv, term, -1)
        else if (typeof wv.findInPage === 'function') {
          try { wv.findInPage(term, { forward: false, findNext: true, matchCase: caseSensitive }) } catch { fallbackHighlight(wv, term) }
        } else fallbackHighlight(wv, term)
      }
      ensureReady(wv, run)
    } catch { }
  }
  const clearFind = () => {
    try { webviewRef.current?.stopFindInPage?.('clearSelection') } catch { }
    setFindStats({ matches: 0, active: false, viaFallback: false })
    findTermRef.current = ''
    setActiveMatch(0)
    if (highlightAll) {
      try { clearAllMarks(webviewRef.current) } catch { }
    }
  }

  // Ensure webview ready before find ops
  const ensureReady = (wv, cb) => {
    try {
      if (!wv) return
      if (wv.isLoading && wv.isLoading()) {
        const handler = () => { wv.removeEventListener('dom-ready', handler); cb() }
        wv.addEventListener('dom-ready', handler)
      } else cb()
    } catch { cb() }
  }

  // Fallback highlighter (single occurrence per text node) if native findInPage not available
  const injectMarkStyles = (wv) => {
    if (marksStyleInjectedRef.current) return
    wv?.executeJavaScript?.(`(function(){ if(document.getElementById('__app_find_mark_styles')) return; const st=document.createElement('style'); st.id='__app_find_mark_styles'; st.textContent='mark.__app_find_mark__{background:#ffe58a;padding:0 2px;border-radius:2px} mark.__app_find_mark_active__{background:#fbbf24;outline:1px solid #f59e0b}'; document.head.appendChild(st); })();`)
    marksStyleInjectedRef.current = true
  }

  const buildHighlightScript = (term) => {
    // Escape for non-regex mode; avoid unescaped ${ inside template by double escaping
    const esc = term
    return "(function(){\n const TERM_RAW=" + JSON.stringify(esc) + "; const REGEX=" + (regexMode ? 'true' : 'false') + "; const CS=" + (caseSensitive ? 'true' : 'false') + "; const CLS='__app_find_mark__'; const ACTIVE='__app_find_mark_active__';\n document.querySelectorAll('.'+CLS).forEach(m=>{const t=document.createTextNode(m.textContent);m.replaceWith(t)});\n let sourcePattern = TERM_RAW; let pattern; try { pattern = REGEX ? new RegExp(sourcePattern, CS?'g':'gi') : new RegExp(sourcePattern.replace(/[.*+?^${}()|[\\]\\]/g,'\\\\$&'), CS?'g':'gi'); } catch(e){ return { error: e.message, matches: 0 }; }\n const walker=document.createTreeWalker(document.body,NodeFilter.SHOW_TEXT); const nodes=[]; while(walker.nextNode()) nodes.push(walker.currentNode); let count=0; for(const n of nodes){ const txt=n.data; let m; pattern.lastIndex=0; let lastIndex=0; const frags=[]; while((m=pattern.exec(txt)) && m[0].length){ const start=m.index; const end=start+m[0].length; frags.push(txt.slice(lastIndex,start)); frags.push({hit:txt.slice(start,end)}); lastIndex=end; if(pattern.lastIndex===start) pattern.lastIndex++; } if(frags.length){ frags.push(txt.slice(lastIndex)); const parent=n.parentNode; if(!parent) continue; const newNodes=[]; for(const f of frags){ if(typeof f==='string'){ if(f) newNodes.push(document.createTextNode(f)); } else { const mk=document.createElement('mark'); mk.className=CLS; mk.textContent=f.hit; newNodes.push(mk); count++; } } for(const nn of newNodes) parent.insertBefore(nn,n); parent.removeChild(n); } } return { matches: count }; })();"
  }

  const highlightAllMarks = (wv, term) => {
    if (!term) return
    injectMarkStyles(wv)
    setFindStats(s => ({ ...s, active: true }))
    wv.executeJavaScript?.(buildHighlightScript(term)).then(res => {
      const matches = res?.matches || 0
      setFindStats({ matches, active: matches > 0, viaFallback: false })
      setActiveMatch(matches > 0 ? 1 : 0)
      if (matches > 0) moveActiveMark(wv, term, 0, 1)
    }).catch(() => { })
  }

  const moveActiveMark = (wv, term, delta, forceIndex) => {
    injectMarkStyles(wv)
    const idx = forceIndex || Math.max(1, Math.min((activeMatch || 1) + delta, findStats.matches || activeMatch))
    wv.executeJavaScript?.(`(function(){ const CLS='__app_find_mark__'; const ACTIVE='__app_find_mark_active__'; const marks=[...document.querySelectorAll('.'+CLS)]; marks.forEach(m=>m.classList.remove(ACTIVE)); if(${idx}>=1 && ${idx}<=marks.length){ const m=marks[${idx}-1]; m.classList.add(ACTIVE); m.scrollIntoView({block:'center'}); return { active:${idx}, total: marks.length }; } return { active:0, total:marks.length }; })();`).then(r => {
      if (r) { setActiveMatch(r.active); setFindStats(s => ({ ...s, matches: r.total })) }
    }).catch(() => { })
  }

  const clearAllMarks = (wv) => {
    wv?.executeJavaScript?.(`(function(){ const CLS='__app_find_mark__'; document.querySelectorAll('.'+CLS).forEach(m=>{ const t=document.createTextNode(m.textContent); m.replaceWith(t); }); })();`)
  }

  const fallbackHighlight = (wv, term) => {
    // Use same highlight-all logic as highlightAllMarks but mark viaFallback
    if (!term) return
    injectMarkStyles(wv)
    wv.executeJavaScript?.(buildHighlightScript(term)).then(res => {
      const matches = res?.matches || 0
      setFindStats({ matches, active: matches > 0, viaFallback: true })
      setActiveMatch(matches > 0 ? 1 : 0)
    }).catch(() => { })
  }

  const rememberSearch = (term) => {
    try {
      const host = (() => { try { return new URL(currentUrl).hostname } catch { return '' } })()
      if (!host || !term) return
      setSearchMemory(mem => {
        const next = { ...mem, [host]: { term, caseSensitive, regexMode, highlightAll } }
        // limit size
        const keys = Object.keys(next)
        if (keys.length > 50) delete next[keys[0]]
        return next
      })
    } catch { }
  }

  // On URL change, restore last search for domain (without auto-finding – user can press Enter)
  useEffect(() => {
    try {
      const host = (() => { try { return new URL(currentUrl).hostname } catch { return '' } })()
      if (host && searchMemory[host]) {
        const memo = searchMemory[host]
        setCaseSensitive(!!memo.caseSensitive)
        setRegexMode(!!memo.regexMode)
        setHighlightAll(!!memo.highlightAll)
        setFindText(memo.term || '')
      }
    } catch { }
  }, [currentUrl])

  // Listen for native found-in-page events to report counts
  useEffect(() => {
    const wv = webviewRef.current
    if (!wv) return
    const listener = (e) => {
      // e.result: { activeMatchOrdinal, matches, selectionArea, finalUpdate }
      const { result } = e
      if (!result) return
      setFindStats({ matches: result.matches || 0, active: !!findTermRef.current, viaFallback: false })
      if (!highlightAll) setActiveMatch(result.activeMatchOrdinal || 0)
      // When cleared (matches 0 & finalUpdate), reset active flag if term missing
      if (result.finalUpdate && (!findTermRef.current || !result.matches)) {
        setFindStats({ matches: 0, active: false, viaFallback: false })
        setActiveMatch(0)
      }
    }
    try { wv.addEventListener('found-in-page', listener) } catch { }
    return () => { try { wv.removeEventListener('found-in-page', listener) } catch { } }
  }, [webviewRef.current])

  const openPreview = (type, url) => {
    // Normalize type for known formats (singularize; detect pdf)
    let t = type
    if (type === 'images') t = 'image'
    if (type === 'videos') t = 'video'
    if (type === 'documents') t = /\.pdf(\?|$)/i.test(url) ? 'pdf' : 'document'
    if (type === 'archives') t = 'archive'
    if (type === 'hls') t = 'hls'
    if (type === 'audio') t = 'audio'
    setPreviewType(t)
    setPreviewUrl(url)
    setZoom(1)
    setFitToScreen(true)
    setPreviewOpen(true)
  }

  const closePreview = () => setPreviewOpen(false)
  const toggleFit = () => setFitToScreen((f) => !f)
  const zoomIn = () => setZoom((z) => Math.min(z + 0.25, 8))
  const zoomOut = () => setZoom((z) => Math.max(z - 0.25, 0.25))
  const resetZoom = () => setZoom(1)
  const goFullscreen = () => {
    const el = previewContainerRef.current || videoRef.current
    if (el && el.requestFullscreen) el.requestFullscreen().catch(() => { })
  }

  // Allow ESC to close preview
  useEffect(() => {
    const onKey = (e) => { if (e.key === 'Escape' && previewOpen) { e.preventDefault(); closePreview() } }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [previewOpen])

  const exportCSV = () => { addHistory({ type: 'export', summary: 'Export CSV', data: {} }); window.api.exportData('csv', results) }
  const exportJSON = () => { addHistory({ type: 'export', summary: 'Export JSON', data: {} }); window.api.exportData('json', results) }
  const exportSQLite = () => { addHistory({ type: 'export', summary: 'Export SQLite', data: {} }); window.api.exportData('sqlite', results) }
  const exportCustom = (format) => {
    const items = (results.custom || []).map(c => ({ ...c }))
    if (!items.length) { setLogLines(l => [...l, 'No custom items to export']); return }
    addHistory({ type: 'export', summary: `Export Custom (${format})`, data: { count: items.length } })
    window.api.exportCustom(format, items)
  }
  const exportCustomJSON = () => exportCustom('json')

  const downloadAllMedia = () => {
    const media = [
      ...results.images.map((u) => ({ url: u, type: 'image' })),
      ...results.videos.map((u) => ({ url: u, type: 'video' })),
      ...results.audio.map((u) => ({ url: u, type: 'audio' })),
      ...results.documents.map((u) => ({ url: u, type: 'document' })),
      ...results.archives.map((u) => ({ url: u, type: 'archive' }))
    ]
    addHistory({ type: 'download', summary: 'Download media (batch)', data: { count: media.length } })
    window.api.downloadMediaBatch(media)
  }

  const downloadZipAllMedia = () => {
    const items = [
      ...results.images.map((u) => ({ url: u, type: 'image' })),
      ...results.videos.map((u) => ({ url: u, type: 'video' })),
      ...results.audio.map((u) => ({ url: u, type: 'audio' })),
      ...results.documents.map((u) => ({ url: u, type: 'document' })),
      ...results.archives.map((u) => ({ url: u, type: 'archive' }))
    ]
    addHistory({ type: 'download', summary: 'ZIP all media', data: { count: items.length } })
    window.api.downloadMediaZip(items, 'all-media')
  }

  const downloadZipByType = (type) => {
    const map = {
      image: results.images.map((u) => ({ url: u, type: 'image' })),
      video: results.videos.map((u) => ({ url: u, type: 'video' })),
      audio: results.audio.map((u) => ({ url: u, type: 'audio' })),
      document: results.documents.map((u) => ({ url: u, type: 'document' })),
      archive: results.archives.map((u) => ({ url: u, type: 'archive' }))
    }
    addHistory({ type: 'download', summary: `ZIP ${type}`, data: { count: (map[type] || []).length, type } })
    window.api.downloadMediaZip(map[type] || [], type)
  }

  const TabTable = ({ items, type }) => {
    if (!items?.length) return (
      <div className="p-6 text-sm muted">No {type} found yet. Run a scrape.</div>
    )
    if (type === 'custom') {
      return (
        <div className="overflow-auto">
          <table className="min-w-full text-sm">
            <thead>
              <tr className="text-left" style={{ background: 'var(--surface-hover)' }}>
                <th className="px-3 py-2">#</th>
                <th className="px-3 py-2">Tag</th>
                <th className="px-3 py-2">Text (truncated)</th>
                <th className="px-3 py-2">Link</th>
                <th className="px-3 py-2">Images</th>
              </tr>
            </thead>
            <tbody>
              {items.map((obj, idx) => (
                <tr key={idx} style={{ borderBottom: '1px solid var(--border)' }}>
                  <td className="px-3 py-2 muted align-top">{idx + 1}</td>
                  <td className="px-3 py-2 align-top">{obj.tag}</td>
                  <td className="px-3 py-2 align-top max-w-[420px] break-all">{obj.text}</td>
                  <td className="px-3 py-2 align-top break-all">
                    {obj.link && <a href={obj.link} onClick={(e) => { e.preventDefault(); window.api.openExternal?.(obj.link) }}>{obj.link}</a>}
                  </td>
                  <td className="px-3 py-2 align-top">
                    {obj.images?.length ? (
                      <div className="flex flex-wrap gap-1">
                        {obj.images.slice(0, 3).map((u, i) => (
                          <img key={i} src={u} alt="thumb" style={{ width: 40, height: 40, objectFit: 'cover', border: '1px solid var(--border)' }} onClick={() => openPreview('images', u)} />
                        ))}
                        {obj.images.length > 3 && <span className="text-[10px] px-1 rounded bg-[var(--surface)]">+{obj.images.length - 3}</span>}
                      </div>
                    ) : '—'}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )
    }
    return (
      <div className="overflow-auto">
        <table className="min-w-full text-sm">
          <thead>
            <tr className="text-left" style={{ background: 'var(--surface-hover)' }}>
              <th className="px-3 py-2">#</th>
              <th className="px-3 py-2">Value</th>
              <th className="px-3 py-2">Actions</th>
            </tr>
          </thead>
          <tbody>
            {items.map((val, idx) => (
              <tr key={idx} style={{ borderBottom: '1px solid var(--border)' }}>
                <td className="px-3 py-2 muted">{idx + 1}</td>
                <td className="px-3 py-2 break-all">
                  {typeof val === 'string' ? val : JSON.stringify(val)}
                </td>
                <td className="px-3 py-2">
                  {type === 'links' && (
                    <>
                      <button className="btn" onClick={async () => {
                        try {
                          const value = typeof val === 'string' ? val : String(val)
                          if (navigator?.clipboard?.writeText) {
                            await navigator.clipboard.writeText(value)
                          } else {
                            // Fallback: create temporary textarea
                            const ta = document.createElement('textarea')
                            ta.value = value
                            ta.style.position = 'fixed'
                            ta.style.left = '-9999px'
                            document.body.appendChild(ta)
                            ta.select()
                            try { document.execCommand('copy') } catch { }
                            document.body.removeChild(ta)
                          }
                          setLogLines(l => [...l.slice(-300), `Copied link: ${value}`])
                        } catch (e) {
                          setLogLines(l => [...l.slice(-300), `Copy failed: ${e?.message || e}`])
                        }
                      }}>Copy</button>
                    </>
                  )}
                  {type !== 'text' && type !== 'links' && (
                    <>
                      {/* Preview only for supported types */}
                      {(['images', 'videos', 'audio', 'documents', 'hls'].includes(type)) && (
                        <button className="btn" onClick={() => openPreview(type, typeof val === 'string' ? val : String(val))}>Preview</button>
                      )}
                      <button className="btn" onClick={() => {
                        const singular = (type === 'images') ? 'image' : (type === 'videos') ? 'video' : (type === 'documents') ? 'document' : (type === 'archives') ? 'archive' : (type === 'audio') ? 'audio' : (type === 'hls') ? 'hls' : type
                        window.api.downloadMedia([{ url: typeof val === 'string' ? val : String(val), type: singular }])
                      }}>Download</button>
                    </>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    )
  }

  const tabData = useMemo(() => ({
    text: results.text,
    images: results.images,
    videos: results.videos,
    audio: results.audio,
    hls: results.hls,
    documents: results.documents,
    archives: results.archives,
    links: results.links,
    custom: results.custom || []
  }), [results])

  // --- Custom selectors helpers ---
  const updateCustomSelector = (idx, patch) => {
    setOptions(o => {
      const list = [...(o.customSelectors || [])]
      if (!list[idx]) return o
      list[idx] = { ...list[idx], ...patch }
      return { ...o, customSelectors: list }
    })
  }
  const removeCustomSelector = (idx) => {
    setOptions(o => ({ ...o, customSelectors: (o.customSelectors || []).filter((_, i) => i !== idx) }))
  }
  const duplicateCustomSelector = (idx) => {
    setOptions(o => {
      const list = [...(o.customSelectors || [])]
      const target = list[idx]
      if (!target) return o
      list.splice(idx + 1, 0, { ...target, label: target.label + '_copy' })
      return { ...o, customSelectors: list }
    })
  }
  const detectDomainPreset = () => {
    let host = ''
    try { host = new URL(currentUrl).hostname } catch { }
    if (!host) return
    const presets = []
    if (/amazon\./i.test(host)) {
      presets.push({ label: 'amazon_item', selector: 'div.s-result-item' })
      presets.push({ label: 'amazon_video', selector: '._cDEzb_iveVideoWrapper_JJ34T.has-ive-video' })
    } else if (/ebay\./i.test(host)) {
      presets.push({ label: 'ebay_item', selector: 'li.s-item' })
    } else if (/aliexpress\./i.test(host)) {
      presets.push({ label: 'ali_item', selector: 'div.product-container' })
    } else if (/etsy\./i.test(host)) {
      presets.push({ label: 'etsy_item', selector: 'li.wt-list-unstyled' })
    }
    if (!presets.length) { setLogLines(l => [...l, 'No domain preset found']); return }
    setOptions(o => ({ ...o, customSelectors: [...(o.customSelectors || []), ...presets] }))
    setLogLines(l => [...l, `Added ${presets.length} preset selector(s)`])
  }

  // Picker support: listen for selector messages from window.postMessage (main inject sends) via DOM event
  useEffect(() => {
    const handler = (e) => {
      if (e?.data && e.data.__PICKER_SELECTOR) {
        const sel = e.data.__PICKER_SELECTOR
        setLogLines(l => [...l, `Picked selector: ${sel}`])
        setOptions(o => ({ ...o, customSelectors: [...(o.customSelectors || []), { label: 'picked', selector: sel, enabled: true }] }))
      }
    }
    window.addEventListener('message', handler)
    return () => window.removeEventListener('message', handler)
  }, [])

  // Override picker to work inside webview (previous implementation only affected app DOM, not page content)
  const startPicker = () => {
    const wv = webviewRef.current
    if (wv?.executeJavaScript) {
      wv.executeJavaScript(`(function(){
        if(window.__extPickerActive) return; window.__extPickerActive=true;
        const STYLE_ID='__ext_picker_style__';
        if(!document.getElementById(STYLE_ID)){
          const st=document.createElement('style'); st.id=STYLE_ID; st.textContent='.__ext_picker_hover__{outline:2px solid #10b981 !important; cursor: crosshair !important;}'; document.head.appendChild(st);
        }
        function buildSelector(el){ if(!el||!el.tagName) return ''; if(el.id) return '#'+el.id.replace(/[^a-zA-Z0-9_-]/g,''); if(el.classList && el.classList.length){ const primary=[...el.classList].filter(c=>c!=='__ext_picker_hover__')[0]; if(primary) return '.'+primary.replace(/[^a-zA-Z0-9_-]/g,''); } const parts=[]; let node=el; let depth=0; while(node && node.tagName && depth<4){ let seg=node.tagName.toLowerCase(); if(node.id){ seg+='#'+node.id.replace(/[^a-zA-Z0-9_-]/g,''); parts.unshift(seg); break; } const cls=[...node.classList||[]].filter(c=>c!=='__ext_picker_hover__')[0]; if(cls) seg+='.'+cls.replace(/[^a-zA-Z0-9_-]/g,''); const parent=node.parentElement; if(parent){ const same=[...parent.children].filter(ch=>ch.tagName===node.tagName); if(same.length>1){ seg+=':nth-of-type('+(same.indexOf(node)+1)+')'; } } parts.unshift(seg); node=node.parentElement; depth++; } return parts.join(' > '); }
        function over(e){ try{ if(window.__extPickerLast && window.__extPickerLast!==e.target){ window.__extPickerLast.classList.remove('__ext_picker_hover__'); } window.__extPickerLast=e.target; e.target.classList.add('__ext_picker_hover__'); e.stopPropagation(); const sel=buildSelector(e.target); console.log('__PICKER_HOVER__:'+sel); }catch(_){} }
        function click(e){ try{ e.preventDefault(); e.stopPropagation(); const sel=buildSelector(e.target); console.log('__PICKER_SELECT__:'+sel); deactivate(); }catch(_){} }
        function deactivate(){ try{ document.removeEventListener('mouseover', over, true); document.removeEventListener('click', click, true); if(window.__extPickerLast) window.__extPickerLast.classList.remove('__ext_picker_hover__'); const style=document.getElementById(STYLE_ID); /* keep style for subsequent runs */ window.__extPickerActive=false; }catch(_){} }
        document.addEventListener('mouseover', over, true); document.addEventListener('click', click, true); window.__extPickerDeactivate=deactivate;
      })();`).catch(() => { })
      setLogLines(l => [...l, 'Picker started (webview). Hover then click element.'])
    } else {
      try { window.api.pickStart(); setLogLines(l => [...l, 'Picker started (app DOM)']) } catch { }
    }
  }
  const stopPicker = () => {
    const wv = webviewRef.current
    if (wv?.executeJavaScript) {
      wv.executeJavaScript(`window.__extPickerDeactivate && window.__extPickerDeactivate();`).catch(() => { })
      setLogLines(l => [...l, 'Picker stopped'])
    } else {
      try { window.api.pickStop(); setLogLines(l => [...l, 'Picker stopped']) } catch { }
    }
  }

  // Listen for picker selections coming from webview console messages
  useEffect(() => {
    const wv = webviewRef.current
    if (!wv) return
    const onConsole = (e) => {
      try {
        const msg = e.message || ''
        if (msg.startsWith('__PICKER_SELECT__:')) {
          const sel = msg.slice('__PICKER_SELECT__:'.length)
          if (!sel) return
          setOptions(o => ({ ...o, customSelectors: [...(o.customSelectors || []), { label: 'picked', selector: sel, enabled: true }] }))
          setHoverSelector('')
          setLogLines(l => [...l, `Picked selector (webview): ${sel}`])
        } else if (msg.startsWith('__PICKER_HOVER__:')) {
          const hs = msg.slice('__PICKER_HOVER__:'.length)
          setHoverSelector(hs)
        }
      } catch { }
    }
    try { wv.addEventListener('console-message', onConsole) } catch { }
    return () => { try { wv.removeEventListener('console-message', onConsole) } catch { } }
  }, [currentUrl])

  const isCustomWindow = typeof window !== 'undefined' && window.location.hash.includes('/custom')

  // Clear helpers
  const clearAllMain = () => {
    if (loading) return
    setResults({
      text: [], images: [], videos: [], audio: [], hls: [], documents: [], archives: [], links: [], custom: []
    })
    setProgress(null)
    setLogLines(l => [...l.slice(-300), 'Cleared all results'])
  }
  const clearCustomOnly = () => {
    if (loading) return
    setResults(r => ({ ...r, custom: [] }))
    setLogLines(l => [...l.slice(-300), 'Cleared custom results'])
  }

  // Listen for custom state broadcasts (from main when opening/updating custom window)
  useEffect(() => {
    if (!isCustomWindow || !window.api?.onCustomState) return
    const off = window.api.onCustomState((state) => {
      if (state.url) {
        setAddress(state.url)
        setCurrentUrl(state.url)
      }
      if (state.options) {
        setOptions(o => ({ ...o, ...state.options, selectors: { ...o.selectors, ...(state.options.selectors || {}) } }))
      }
      if (Array.isArray(state.customSelectors)) {
        setOptions(o => ({ ...o, customSelectors: state.customSelectors }))
      } else if (state.options?.customSelectors) {
        setOptions(o => ({ ...o, customSelectors: state.options.customSelectors }))
      }
    })
    return () => off?.()
  }, [isCustomWindow])

  if (isCustomWindow) {
    // Custom window specific navigate (avoid main window nav lock quirks)
    const customNavigate = () => {
      const normalize = (u) => {
        try { new URL(u); return u } catch { return /^https?:\/\//i.test(u) ? u : `https://${u}` }
      }
      const target = normalize(address.trim())
      setAddress(target)
      setCurrentUrl(target)
      try {
        const wv = webviewRef.current
        if (wv) {
          const currentSrc = wv.getAttribute('src')
          // Force reload if same
          if (currentSrc === target) {
            try { wv.reload() } catch { }
          } else if (typeof wv.loadURL === 'function') {
            wv.loadURL(target)
          } else {
            wv.setAttribute('src', target)
          }
        }
      } catch { }
      setLogLines(l => [...l.slice(-300), `[NAV] -> ${target}`])
    }

    const customRunCustomScrape = () => {
      if (loading) return
      const selectors = (options.customSelectors || [])
        .filter(s => s.enabled !== false && s.selector)
        .map(s => ({ label: s.label || 'custom', selector: s.selector, deep: !!s.deep }))
      if (!selectors.length) { setLogLines(l => [...l, 'No custom selectors defined']); return }
      setLoading(true)
      window.api.customScrapeStart({
        url: currentUrl || address.trim(),
        selectors,
        engine: 'playwright',
        maxPages: options.maxPages || 1,
        pagination: options.nextSelector ? { mode: 'next', nextSelector: options.nextSelector } : {},
        options: {
          userAgent: options.userAgent,
          cookies: options.cookies,
          infiniteScroll: options.infiniteScroll,
          scrollTimeoutMs: options.scrollTimeoutMs,
          maxScrolls: options.maxScrolls,
          waitAfterLoadMs: options.waitAfterLoadMs
        }
      })
    }

    const customGoBack = () => {
      try {
        const wv = webviewRef.current
        if (wv && typeof wv.canGoBack === 'function' && wv.canGoBack()) {
          wv.goBack()
          setLogLines(l => [...l.slice(-300), '[NAV] Back'])
          // slight delay so webview updates URL, then sync address/currentUrl
          setTimeout(() => {
            try {
              const u = wv.getURL?.()
              if (u) { setCurrentUrl(u); setAddress(u) }
            } catch { }
          }, 250)
        } else {
          setLogLines(l => [...l.slice(-300), 'No back history'])
        }
      } catch { }
    }
    // Dedicated custom window: only show CustomView (no webview, no history sidebar, simplified header)
    return (
      <div className={`h-full flex flex-col density-${density}`}>
        <header className="p-2 flex items-center gap-2 toolbar" style={{ borderBottom: '1px solid var(--border)', background: 'var(--surface2)' }}>
          <div className="font-semibold text-sm">Custom Workspace</div>
          <input
            id="custom-url-input"
            className="input flex-1 min-w-[240px]"
            value={address}
            onChange={(e) => setAddress(e.target.value)}
            onKeyDown={(e) => { if (e.key === 'Enter') { customNavigate(); } }}
            placeholder="Paste URL..."
          />
          <button className="btn" title="Navigate / set current URL" onClick={customNavigate}>Open</button>
          <button className="btn" onClick={clearCustomOnly} disabled={loading}>Clear Custom</button>
          <span className="hidden md:flex items-center gap-2 text-[10px] uppercase tracking-wide px-2 py-1 rounded" style={{ background: 'var(--surface)', border: '1px solid var(--border)' }}>
            <label className="flex items-center gap-1">
              <span>Pages</span>
              <input className="input w-14 py-1" value={options.maxPages} onChange={(e) => setOptions(o => ({ ...o, maxPages: Number(e.target.value) || 1 }))} />
            </label>
            <label className="flex items-center gap-1">
              <span>Next sel</span>
              <input className="input w-40 py-1" value={options.nextSelector} onChange={(e) => setOptions(o => ({ ...o, nextSelector: e.target.value }))} placeholder="> a[rel=next]" />
            </label>
          </span>
          <div className="hidden lg:flex items-center gap-1 text-[10px]">
            <input
              className="input w-56 py-1"
              placeholder="Add selectors/tags (Enter)"
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  const raw = e.currentTarget.value.trim()
                  if (!raw) return
                  const parts = raw.split(/[,\n]+/).map(s => s.trim()).filter(Boolean)
                  if (parts.length) {
                    setOptions(o => {
                      const existing = new Set((o.customSelectors || []).map(c => c.selector))
                      const add = parts.filter(p => !existing.has(p)).map(p => ({ label: p.replace(/[^a-z0-9_-]+/ig, '_').slice(0, 30) || 'item', selector: p, enabled: true }))
                      return { ...o, customSelectors: [...(o.customSelectors || []), ...add] }
                    })
                  }
                  e.currentTarget.value = ''
                }
              }}
            />
          </div>
          <button className="btn" onClick={customRunCustomScrape} disabled={loading}>{loading ? 'Custom…' : 'Run Custom'}</button>
          <button className="btn" onClick={() => window.api.customScrapeStop()} disabled={!loading}>Stop</button>
          <div className="relative group">
            <button className="btn">Export ▾</button>
            <div className="absolute hidden group-hover:block right-0 mt-2 w-40 card p-1 z-50">
              <button className="btn w-full mb-1" onClick={() => exportCustom('json')}>JSON</button>
              <button className="btn w-full mb-1" onClick={() => exportCustom('csv')}>CSV</button>
              <button className="btn w-full" onClick={() => exportCustom('sqlite')}>SQLite</button>
            </div>
          </div>
          <button className="btn" onClick={startPicker}>Pick</button>
          <button className="btn" onClick={stopPicker}>Stop</button>
        </header>
        <div className="flex-1 min-h-0 grid grid-cols-1 lg:grid-cols-2 gap-3 p-3" style={{ background: 'var(--surface)' }}>
          <section className="card flex flex-col overflow-hidden min-h-[240px]">
            <div className="px-3 py-2 flex items-center justify-between" style={{ borderBottom: '1px solid var(--border)', background: 'var(--surface2)' }}>
              <div className="text-xs muted truncate">{currentUrl || address || 'No URL'}</div>
              <div className="text-[10px] uppercase muted">{loading ? 'Running…' : progress?.message || 'Idle'}</div>
            </div>
            <div className="flex-1 min-h-0">
              {/* eslint-disable-next-line react/no-unknown-property */}
              <webview key={currentUrl} ref={webviewRef} src={currentUrl}
                style={{ display: 'inline-flex', width: '100%', height: '100%' }}
                disablewebsecurity="true"
              ></webview>
            </div>
          </section>
          <section className="card flex flex-col overflow-hidden min-h-0">
            <div className="px-3 py-2 flex items-center justify-between" style={{ borderBottom: '1px solid var(--border)', background: 'var(--surface2)' }}>
              <div className="font-semibold text-sm">Custom Selectors</div>
              <div className="text-[10px] uppercase muted">{(results.custom || []).length} items</div>
            </div>
            <div className="flex-1 min-h-0">
              <CustomView
                items={results.custom || []}
                options={options}
                setOptions={setOptions}
                updateCustomSelector={updateCustomSelector}
                duplicateCustomSelector={duplicateCustomSelector}
                removeCustomSelector={removeCustomSelector}
                detectDomainPreset={detectDomainPreset}
                startPicker={startPicker}
                stopPicker={stopPicker}
                exportCustom={exportCustom}
                runScrape={customRunCustomScrape}
                goBack={customGoBack}
                loading={loading}
                currentUrl={currentUrl}
              />
            </div>
          </section>
        </div>
        <div className="h-32 overflow-auto text-xs p-2 muted" style={{ borderTop: '1px solid var(--border)', background: 'var(--surface2)' }}>
          {logLines.map((l, i) => (<div key={i} className="whitespace-pre-wrap">{l}</div>))}
        </div>
      </div>
    )
  }

  return (
    <>
      <div className={`h-full flex flex-col density-${density}`}>
        <header className="p-3 toolbar">
          <div className="flex flex-wrap gap-2 items-center">
            <input id="url-input" className={`input flex-1 min-w-[220px] ${density === 'compact' ? 'py-1' : ''}`} value={address} onChange={(e) => setAddress(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') navigate() }} placeholder="Paste a URL..." />
            <select className="select" value={engine} onChange={(e) => setEngine(e.target.value)}>
              {ENGINES.map((e) => <option key={e.id} value={e.id}>{e.label}</option>)}
            </select>
            <button className="btn" onClick={navigate}><img src={IconOpen} width={16} height={16} /> <span className="btn-label">Open</span></button>
            {!showCustomView && (
              <button className="btn primary" onClick={startScrape} disabled={loading}><img src={IconScrape} width={16} height={16} /> <span className="btn-label">{loading ? 'Scraping...' : 'Scrape'}</span></button>
            )}
            <button className="btn" onClick={async () => { try { await window.api.stopScrape(); } catch { } finally { setLoading(false) } }} disabled={!loading}>Stop</button>
            {!showCustomView && <button className="btn" onClick={clearAllMain} disabled={loading}>Clear All</button>}
            <button className={`btn ${historyOpen ? 'primary' : ''}`} title="Toggle history" onClick={() => setHistoryOpen(o => !o)}>History</button>
            <div className="flex items-center gap-2">
              <input
                id="find-input"
                className={`input w-44 ${density === 'compact' ? 'py-1' : ''}`}
                placeholder="Find..."
                value={findText}
                onChange={(e) => setFindText(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') { e.shiftKey ? findPrev() : findNext(); e.preventDefault() }
                  else if (e.key === 'Escape') { clearFind(); setFindText('') }
                }}
              />
              <button className="btn subtle" title="Find first" onClick={findInPage}><span className="btn-label hidden sm:inline">Find</span></button>
              <button className="btn subtle" title="Previous (Shift+Enter)" onClick={findPrev}>Prev</button>
              <button className="btn subtle" title="Next (Enter)" onClick={findNext}>Next</button>
              <button className="btn ghost" title="Clear" onClick={() => { clearFind(); setFindText('') }}>×</button>
            </div>
            {/* Full actions on xl+ */}
            <div className="ml-auto hidden xl:flex gap-2">
              <select className="select" title="Density" value={density} onChange={e => setDensity(e.target.value)}>
                <option value="comfy">Comfy</option>
                <option value="cozy">Cozy</option>
                <option value="compact">Compact</option>
              </select>
              <select className="select" value={theme} onChange={e => setTheme(e.target.value)}>
                <option value="system">System</option>
                <option value="light">Light</option>
                <option value="dark">Dark</option>
              </select>
              <button className="btn" onClick={exportCSV}><img src={IconExport} width={16} height={16} /> <span className="btn-label">CSV</span></button>
              <button className="btn" onClick={exportJSON}><img src={IconExport} width={16} height={16} /> <span className="btn-label">JSON</span></button>
              <button className="btn" onClick={exportSQLite}><img src={IconExport} width={16} height={16} /> <span className="btn-label">SQLite</span></button>
              <div className="relative group">
                <button className="btn">Custom ▾</button>
                <div className="absolute hidden group-hover:block right-0 mt-2 w-40 card p-1 z-50">
                  <button className="btn w-full mb-1" onClick={() => exportCustom('json')}>JSON</button>
                  <button className="btn w-full mb-1" onClick={() => exportCustom('csv')}>CSV</button>
                  <button className="btn w-full" onClick={() => exportCustom('sqlite')}>SQLite</button>
                </div>
              </div>
              <button className="btn" onClick={downloadAllMedia}><img src={IconDownload} width={16} height={16} /> <span className="btn-label">Download</span></button>
              <button className="btn" onClick={downloadZipAllMedia}><img src={IconDownload} width={16} height={16} /> <span className="btn-label">ZIP: All</span></button>
              <div className="relative group">
                <button className="btn">ZIP: Types ▾</button>
                <div className="absolute hidden group-hover:block right-0 mt-2 w-40 card p-1 z-50">
                  <button className="btn w-full mb-1" onClick={() => downloadZipByType('image')}>Images</button>
                  <button className="btn w-full mb-1" onClick={() => downloadZipByType('video')}>Videos</button>
                  <button className="btn w-full mb-1" onClick={() => downloadZipByType('audio')}>Audio</button>
                  <button className="btn w-full mb-1" onClick={() => downloadZipByType('document')}>Documents</button>
                  <button className="btn w-full" onClick={() => downloadZipByType('archive')}>Archives</button>
                </div>
              </div>
            </div>
            {/* Compact actions on small screens */}
            <div className="ml-auto xl:hidden relative">
              <button className="btn" onClick={() => setActionsOpen(o => !o)} aria-haspopup="menu" aria-expanded={actionsOpen}>More ▾</button>
              {actionsOpen && (
                <div className="absolute right-0 mt-2 w-56 card p-1 z-50" onMouseLeave={() => setActionsOpen(false)}>
                  <div className="mb-1">
                    <select className="select w-full" value={density} onChange={e => { setDensity(e.target.value); setActionsOpen(false) }}>
                      <option value="comfy">Comfy</option>
                      <option value="cozy">Cozy</option>
                      <option value="compact">Compact</option>
                    </select>
                  </div>
                  <div className="mb-1">
                    <select className="select w-full" value={theme} onChange={e => { setTheme(e.target.value); setActionsOpen(false) }}>
                      <option value="system">Theme: System</option>
                      <option value="light">Theme: Light</option>
                      <option value="dark">Theme: Dark</option>
                    </select>
                  </div>
                  <button className="btn w-full mb-1" onClick={() => { exportCSV(); setActionsOpen(false) }}>Export CSV</button>
                  <button className="btn w-full mb-1" onClick={() => { exportJSON(); setActionsOpen(false) }}>Export JSON</button>
                  <button className="btn w-full mb-1" onClick={() => { exportJSON(); setActionsOpen(false) }}>Export JSON</button>
                  <button className="btn w-full mb-1" onClick={() => { exportSQLite(); setActionsOpen(false) }}>Export SQLite</button>
                  <button className="btn w-full" onClick={() => { downloadAllMedia(); setActionsOpen(false) }}>Download media</button>
                </div>
              )}
            </div>
          </div>
          <div className="mt-2 flex flex-wrap gap-2 text-xs muted">
            <label className="flex items-center gap-2">
              <input type="checkbox" checked={options.pagination} onChange={e => setOptions(o => ({ ...o, pagination: e.target.checked }))} /> Pagination
            </label>
            <label className="flex items-center gap-2">
              <input type="checkbox" checked={options.infiniteScroll} onChange={e => setOptions(o => ({ ...o, infiniteScroll: e.target.checked }))} /> Infinite scroll
            </label>
            <span>Scroll timeout: <input className={`w-16 input ${density === 'compact' ? 'py-1' : ''}`} value={options.scrollTimeoutMs} onChange={e => setOptions(o => ({ ...o, scrollTimeoutMs: Number(e.target.value) || 0 }))} /></span>
            <span>Max scrolls: <input className={`w-12 input ${density === 'compact' ? 'py-1' : ''}`} value={options.maxScrolls} onChange={e => setOptions(o => ({ ...o, maxScrolls: Number(e.target.value) || 0 }))} /></span>
            <span>Next selector: <input className={`w-40 input ${density === 'compact' ? 'py-1' : ''}`} value={options.nextSelector} onChange={e => setOptions(o => ({ ...o, nextSelector: e.target.value }))} placeholder="> a[rel=next]" /></span>
            <span>Max pages: <input className={`w-16 input ${density === 'compact' ? 'py-1' : ''}`} value={options.maxPages} onChange={e => setOptions(o => ({ ...o, maxPages: Number(e.target.value) || 1 }))} /></span>
          </div>
        </header>

        <main className="flex-1 min-h-0 overflow-hidden grid grid-cols-1 lg:grid-cols-2 gap-3 p-3" style={{ background: 'var(--surface)' }}>
          <section className="card flex flex-col overflow-hidden min-h-[300px]">
            <div className="px-3 py-2 flex items-center gap-2" style={{ borderBottom: '1px solid var(--border)', background: 'var(--surface2)' }}>
              <button className={`btn subtle ${caseSensitive ? 'primary' : ''}`} title="Case sensitive" onClick={() => setCaseSensitive(c => !c)}>Aa</button>
              <button className={`btn subtle ${regexMode ? 'primary' : ''}`} title="Regex mode" onClick={() => setRegexMode(r => !r)}>.*</button>
              <button className={`btn subtle ${highlightAll ? 'primary' : ''}`} title="Highlight all" onClick={() => { setHighlightAll(h => !h); setTimeout(() => { if (!highlightAll && findText.trim()) findInPage() }, 0) }}>All</button>
              {(findStats.active && (findStats.matches || activeMatch)) && (
                <span className="text-[11px] muted whitespace-nowrap">
                  {highlightAll ? (activeMatch ? `${activeMatch}/${findStats.matches}` : `${findStats.matches}`) : (activeMatch ? `${activeMatch}/${findStats.matches}` : `${findStats.matches}`)}
                  {findStats.viaFallback ? ' (fb)' : ''}
                </span>
              )}
              {findStats.active && (
                <span className="text-[11px] muted whitespace-nowrap">{findStats.matches} match{findStats.matches === 1 ? '' : 'es'}{findStats.viaFallback ? ' (fallback)' : ''}</span>
              )}
              <div className="text-sm muted">Webview</div>
            </div>
            <div className="flex-1 min-h-0">
              {/* eslint-disable-next-line react/no-unknown-property */}
              <webview ref={webviewRef} src={currentUrl} style={{ display: 'inline-flex', width: '100%', height: '100%' }} disablewebsecurity="true"></webview>
            </div>
          </section>

          <section className="card flex flex-col overflow-hidden min-h-0">
            <div className="px-3 py-2 flex items-center gap-2 gap-y-2 flex-wrap" style={{ borderBottom: '1px solid var(--border)', background: 'var(--surface2)' }}>
              <div className="flex gap-1 flex-wrap flex-1 min-w-[240px]">
                {TABS.map((t) => (
                  <button key={t} className={`tab ${activeTab === t ? 'tab-active' : ''}`} onClick={() => setActiveTab(t)}>
                    {t.toUpperCase()}
                    <span className="ml-1 text-xs muted">({tabData[t]?.length || 0})</span>
                  </button>
                ))}
              </div>
              <div className="ml-auto text-xs muted whitespace-nowrap w-full sm:w-auto mt-1 sm:mt-0">
                {loading ? 'Working...' : progress?.message || 'Idle'} · Ctrl+Shift+P for commands
              </div>
            </div>
            {!showCustomView && (
              <div className="flex-1 overflow-auto grid grid-cols-1 xl:grid-cols-3">
                <div className="xl:col-span-2 min-h-[240px]">
                  <TabTable items={tabData[activeTab]} type={activeTab} />
                </div>
                <aside className="p-3 text-sm" style={{ borderLeft: '1px solid var(--border)', background: 'var(--surface2)' }}>
                  <div className="font-semibold mb-2">Advanced</div>
                  <div className="space-y-2">
                    <div>
                      <div className="text-xs muted mb-1">Custom selectors (CSS)</div>
                      <div className="grid grid-cols-2 gap-2">
                        <label className="flex items-center gap-2">Text <input className="input" value={options.selectors.text} onChange={e => setOptions(o => ({ ...o, selectors: { ...o.selectors, text: e.target.value } }))} /></label>
                        <label className="flex items-center gap-2">Images <input className="input" value={options.selectors.images} onChange={e => setOptions(o => ({ ...o, selectors: { ...o.selectors, images: e.target.value } }))} /></label>
                        <label className="flex items-center gap-2">Videos <input className="input" value={options.selectors.videos} onChange={e => setOptions(o => ({ ...o, selectors: { ...o.selectors, videos: e.target.value } }))} /></label>
                        <label className="flex items-center gap-2">Audio <input className="input" value={options.selectors.audio} onChange={e => setOptions(o => ({ ...o, selectors: { ...o.selectors, audio: e.target.value } }))} /></label>
                        <label className="flex items-center gap-2 col-span-2">Custom (single)
                          <input className="input flex-1" placeholder="e.g. div.s-result-item" value={options.selectors.custom} onChange={e => setOptions(o => ({ ...o, selectors: { ...o.selectors, custom: e.target.value } }))} />
                        </label>
                      </div>
                    </div>
                    <div className="flex gap-2">
                      <button className="btn relative" onClick={() => {
                        try {
                          window.api.openCustomWindow({ url: currentUrl, options })
                        } catch {
                          setShowCustomView(true)
                        }
                      }}>
                        Open Custom Workspace ▶ (Window)
                        {options.customSelectors?.length > 0 && (
                          <span className="ml-2 px-1 rounded text-[10px] font-semibold"
                            style={{ background: 'var(--surface)', border: '1px solid var(--border)' }}
                            title={`${options.customSelectors.length} custom selector${options.customSelectors.length === 1 ? '' : 's'}`}
                          >{options.customSelectors.length}</span>
                        )}
                      </button>
                    </div>
                    <div className="flex items-center gap-2">
                      <button className="btn" onClick={async () => {
                        const cookies = await window.api.importCookies()
                        if (Array.isArray(cookies)) setOptions(o => ({ ...o, cookies }))
                      }}>Import Cookies</button>
                      <div className="text-xs muted">{options.cookies?.length || 0} cookies loaded</div>
                    </div>
                    <div>
                      <div className="text-xs muted mb-1">Presets</div>
                      <div className="flex flex-wrap gap-2">
                        {['instagram', 'reddit', 'twitter', 'facebook'].map(p => (
                          <button key={p} className="btn" onClick={() => {
                            const presets = {
                              instagram: { selectors: { images: 'img[src], source[srcset]', videos: 'video[src], video source[src]' } },
                              reddit: { selectors: { images: 'img[src]', videos: 'video source[src], video[src]' } },
                              twitter: { selectors: { images: 'img[src]', videos: 'video[src], video source[src]' } },
                              facebook: { selectors: { images: 'img[src]', videos: 'video[src], video source[src]' } }
                            }
                            setOptions(o => ({ ...o, selectors: { ...o.selectors, ...(presets[p].selectors || {}) } }))
                          }}>{p}</button>
                        ))}
                        <button className="btn ghost" onClick={async () => {
                          await window.api.settingsReset()
                          // Reset to defaults
                          setEngine('cheerio')
                          setDensity('cozy')
                          setTheme('system')
                          setOptions({
                            pagination: true,
                            infiniteScroll: true,
                            scrollTimeoutMs: 800,
                            maxScrolls: 20,
                            waitAfterLoadMs: 800,
                            userAgent: '',
                            nextSelector: '',
                            maxPages: 1,
                            selectors: {
                              text: 'p, h1, h2, h3, h4, h5, h6, li',
                              images: 'img[src]',
                              videos: 'video source[src], video[src]',
                              audio: 'audio source[src], audio[src]'
                            },
                            cookies: []
                          })
                        }}>Reset defaults</button>
                      </div>
                    </div>
                  </div>
                </aside>
                <div className="h-32 overflow-auto text-xs p-2 muted xl:col-span-3" style={{ borderTop: '1px solid var(--border)', background: 'var(--surface2)' }}>
                  {logLines.map((l, i) => (<div key={i} className="whitespace-pre-wrap">{l}</div>))}
                </div>
              </div>
            )}
            {showCustomView && (
              <div className="flex-1 min-h-0">
                <CustomView
                  items={results.custom || []}
                  options={options}
                  setOptions={setOptions}
                  updateCustomSelector={updateCustomSelector}
                  duplicateCustomSelector={duplicateCustomSelector}
                  removeCustomSelector={removeCustomSelector}
                  detectDomainPreset={detectDomainPreset}
                  startPicker={startPicker}
                  stopPicker={stopPicker}
                  exportCustom={exportCustom}
                  runScrape={startScrape}
                  goBack={() => setShowCustomView(false)}
                  loading={loading}
                  currentUrl={currentUrl}
                />
              </div>
            )}
          </section>
        </main>
      </div>
      {paletteOpen && (
        <div className="fixed inset-0 bg-black/40 flex items-start justify-center pt-24" onClick={() => setPaletteOpen(false)}>
          <div className="w-[600px] card overflow-hidden" onClick={(e) => e.stopPropagation()}>
            <div className="p-2" style={{ borderBottom: '1px solid var(--border)', background: 'var(--surface2)' }}>
              <input id="palette-input" className="input w-full" placeholder="Type a command... (e.g., scrape, export csv)" value={paletteQuery} onChange={(e) => setPaletteQuery(e.target.value)} onKeyDown={(e) => {
                if (e.key === 'Escape') setPaletteOpen(false)
              }} />
            </div>
            <Palette
              query={paletteQuery}
              onRun={(fn) => { fn(); setPaletteOpen(false); setPaletteQuery('') }}
              commands={[
                { name: 'Open URL in webview', run: navigate },
                { name: 'Start Scrape', run: startScrape },
                { name: 'Export JSON', run: exportJSON },
                { name: 'Export CSV', run: exportCSV },
                { name: 'Export SQLite', run: exportSQLite },
                { name: 'Export Custom JSON', run: exportCustomJSON },
                { name: 'Export Custom CSV', run: () => exportCustom('csv') },
                { name: 'Export Custom SQLite', run: () => exportCustom('sqlite') },
                { name: 'Start Picker', run: startPicker },
                { name: 'Stop Picker', run: stopPicker },
                { name: 'Download all media', run: downloadAllMedia },
                { name: 'Show Onboarding Again', run: () => { setShowOnboarding(true); setOnboardingNeverShow(false); window.api.settingsSet({ onboardingNeverShow: false }) } },
                { name: 'Toggle Pagination', run: () => setOptions(o => ({ ...o, pagination: !o.pagination })) },
                { name: 'Toggle Infinite Scroll', run: () => setOptions(o => ({ ...o, infiniteScroll: !o.infiniteScroll })) },
                { name: 'Set Max Pages: 1', run: () => setOptions(o => ({ ...o, maxPages: 1 })) },
                { name: 'Set Max Pages: 3', run: () => setOptions(o => ({ ...o, maxPages: 3 })) },
                { name: 'Set Max Pages: 5', run: () => setOptions(o => ({ ...o, maxPages: 5 })) },
                { name: 'Density: Comfy', run: () => setDensity('comfy') },
                { name: 'Density: Cozy', run: () => setDensity('cozy') },
                { name: 'Density: Compact', run: () => setDensity('compact') },
                { name: 'Theme: System', run: () => setTheme('system') },
                { name: 'Theme: Light', run: () => setTheme('light') },
                { name: 'Theme: Dark', run: () => setTheme('dark') },
                { name: 'Focus URL', run: () => document.getElementById('url-input')?.focus() },
                { name: 'Focus Find', run: () => document.getElementById('find-input')?.focus() }
              ]}
            />
          </div>
        </div>
      )}

      {previewOpen && (
        <div className="fixed inset-0 bg-black/70 flex items-center justify-center p-4 z-[100]" onClick={closePreview}>
          <div className="w-[92vw] h-[88vh] card overflow-hidden flex flex-col" onClick={(e) => e.stopPropagation()}>
            <div className="px-3 py-2 flex items-center gap-2" style={{ borderBottom: '1px solid var(--border)', background: 'var(--surface2)' }}>
              <div className="text-sm flex-1 truncate">Preview · {previewType?.toUpperCase()} · {previewUrl}</div>
              <div className="flex items-center gap-2">
                <button className="btn" onClick={toggleFit}>{fitToScreen ? 'Actual size' : 'Fit to screen'}</button>
                <button className="btn" onClick={zoomOut} disabled={fitToScreen}>-</button>
                <button className="btn" onClick={resetZoom} disabled={fitToScreen}>100%</button>
                <button className="btn" onClick={zoomIn} disabled={fitToScreen}>+</button>
                <button className="btn" onClick={goFullscreen}>Fullscreen</button>
                <button className="btn" onClick={() => {
                  const t = (previewType === 'pdf') ? 'document' : (previewType === 'image' ? 'image' : (previewType === 'video' ? 'video' : (previewType === 'audio' ? 'audio' : (previewType === 'hls' ? 'hls' : 'document'))))
                  window.api.downloadMedia([{ url: previewUrl, type: t }])
                }}>Download</button>
                <button className="btn" onClick={() => window.api.openExternal?.(previewUrl)}>Open External</button>
                <button className="btn" onClick={closePreview}>Close</button>
              </div>
            </div>
            <div className="flex-1 bg-black/50" ref={previewContainerRef} style={{ display: 'grid', placeItems: 'center' }}>
              {previewType === 'image' && (
                <div className="w-full h-full overflow-auto flex items-center justify-center p-2">
                  <img
                    src={previewUrl}
                    alt="preview"
                    style={fitToScreen ? {
                      maxWidth: '100%',
                      maxHeight: '100%',
                      objectFit: 'contain'
                    } : {
                      transform: `scale(${zoom})`,
                      transformOrigin: 'center',
                      display: 'block'
                    }}
                  />
                </div>
              )}
              {previewType === 'video' && (
                <div className="w-full h-full overflow-auto flex items-center justify-center p-2">
                  <div style={{ maxWidth: '100%', maxHeight: '100%' }}>
                    <video ref={videoRef} src={previewUrl} controls playsInline
                      style={fitToScreen ? { width: '100%', height: 'auto', maxHeight: '100%' } : { transform: `scale(${zoom})`, transformOrigin: 'center' }} />
                  </div>
                </div>
              )}
              {previewType === 'audio' && (
                <div className="w-full h-full flex items-center justify-center p-2">
                  <audio src={previewUrl} controls style={{ width: '80%' }} />
                </div>
              )}
              {previewType === 'pdf' && (
                <iframe title="pdf" src={previewUrl} style={{ width: '100%', height: '100%', border: 'none', background: 'white' }} />
              )}

              {previewType === 'document' && (
                <div className="p-6 text-center text-sm">
                  Preview not available. Use "Open External" or download.
                </div>
              )}

              {previewType === 'hls' && (
                <div className="p-6 text-center text-sm">
                  HLS playback isn’t enabled yet. Use "Open External" or download. If you want in-app HLS, I can add hls.js.
                </div>
              )}
            </div>
          </div>
        </div>
      )}
      {showOnboarding && !onboardingNeverShow && (
        <Onboarding
          initialConsent={telemetryConsent}
          onConsentChange={(v) => { setTelemetryConsent(v); window.api.settingsSet({ telemetryConsent: v }) }}
          onFinish={() => { setShowOnboarding(false) }}
          onNeverShowAgain={() => { setOnboardingNeverShow(true); setShowOnboarding(false); window.api.settingsSet({ onboardingNeverShow: true }) }}
        />
      )}
      {historyOpen && (
        <div className="fixed inset-y-0 left-0 w-80 z-50 flex flex-col shadow-lg" style={{ background: 'var(--surface2)', borderRight: '1px solid var(--border)' }}>
          <div className="px-3 py-2 flex items-center gap-2" style={{ borderBottom: '1px solid var(--border)', background: 'var(--surface)' }}>
            <div className="font-semibold flex-1">History</div>
            <button className="btn ghost" title="Export history JSON" onClick={() => {
              try {
                const blob = new Blob([JSON.stringify(history, null, 2)], { type: 'application/json' })
                const url = URL.createObjectURL(blob)
                const a = document.createElement('a')
                a.href = url; a.download = `history-${new Date().toISOString().replace(/[:]/g, '-')}.json`
                document.body.appendChild(a); a.click(); document.body.removeChild(a)
                URL.revokeObjectURL(url)
              } catch { }
            }}>Export</button>
            <button className="btn ghost" title="Clear history" onClick={async () => {
              const ids = history.map(h => h.id)
              for (const id of ids) { try { await window.api.historyDelete({ id }) } catch { } }
              setHistory([])
            }}>Clear</button>
            <button className="btn" onClick={() => setHistoryOpen(false)}>×</button>
          </div>
          <div className="p-2" style={{ borderBottom: '1px solid var(--border)' }}>
            <input className="input w-full text-xs" placeholder="Filter (regex ok)..." value={historyFilter} onChange={e => setHistoryFilter(e.target.value)} />
            <div className="mt-2 flex gap-2 text-[10px] uppercase tracking-wide opacity-60">
              <span>Session: {sessionIdRef.current}</span>
              <span>Total: {history.length}</span>
              <span>Pinned: {history.filter(h => h.pinned).length}</span>
            </div>
          </div>
          <div className="flex-1 overflow-auto text-xs">
            {groupHistory(history, historyFilter).map(group => (
              <div key={group.key} className="mb-3">
                <div className="px-3 py-1 text-[10px] uppercase font-semibold opacity-70 sticky top-0" style={{ background: 'var(--surface2)' }}>{group.label}</div>
                {group.items.map(h => (
                  <HistoryItem
                    key={h.id}
                    item={h}
                    onPin={async (id) => {
                      const target = history.find(x => x.id === id)
                      if (!target) return
                      const newPinned = !target.pinned
                      try { await window.api.historyUpdate({ id, pinned: newPinned }) } catch { }
                      setHistory(list => list.map(it => it.id === id ? { ...it, pinned: newPinned } : it))
                    }}
                    onRename={async (id, summary) => {
                      try { await window.api.historyUpdate({ id, summary }) } catch { }
                      setHistory(list => list.map(it => it.id === id ? { ...it, summary } : it))
                    }}
                    onDelete={async (id) => {
                      try { await window.api.historyDelete({ id }) } catch { }
                      setHistory(list => list.filter(it => it.id !== id))
                    }}
                    onAction={(i) => {
                      if (i.type === 'navigate' && i.data?.url) {
                        setAddress(i.data.url); setCurrentUrl(i.data.url); navigate()
                      } else if (i.type === 'scrape' && i.data?.url) {
                        setEngine(i.data.engine || 'cheerio'); setCurrentUrl(i.data.url); setTimeout(() => startScrape(), 50)
                      } else if (i.type === 'export') {
                        if (i.summary.includes('CSV')) exportCSV(); else if (i.summary.includes('JSON')) exportJSON(); else if (i.summary.includes('SQLite')) exportSQLite();
                      }
                    }}
                  />
                ))}
              </div>
            ))}
            {history.length === 0 && <div className="p-3 muted">No history yet.</div>}
          </div>
        </div>
      )}
    </>
  )
}

export default App

function Palette({ query, onRun, commands }) {
  const [highlight, setHighlight] = useState(0)
  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase()
    if (!q) return commands
    return commands.filter(c => c.name.toLowerCase().includes(q))
  }, [query, commands])
  useEffect(() => setHighlight(0), [query])
  useEffect(() => {
    const onKey = (e) => {
      if (e.key === 'ArrowDown') { e.preventDefault(); setHighlight(h => Math.min(h + 1, filtered.length - 1)) }
      else if (e.key === 'ArrowUp') { e.preventDefault(); setHighlight(h => Math.max(h - 1, 0)) }
      else if (e.key === 'Enter') { e.preventDefault(); const cmd = filtered[highlight]; cmd && onRun(cmd.run) }
      else if (e.key === 'Escape') { }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [filtered, highlight, onRun])
  return (
    <div className="max-h-80 overflow-auto">
      {filtered.length === 0 && <div className="p-3 text-sm muted">No commands</div>}
      {filtered.map((c, i) => (
        <div
          key={c.name}
          className={`px-3 py-2 text-sm cursor-pointer`}
          style={i === highlight ? { background: 'var(--surface-hover)' } : undefined}
          onMouseEnter={() => setHighlight(i)}
          onClick={() => onRun(c.run)}
        >
          {c.name}
        </div>
      ))}
    </div>
  )
}

function HistoryItem({ item, onAction }) {
  const ts = new Date(item.ts).toLocaleTimeString()
  const [hover, setHover] = useState(false)
  const [renaming, setRenaming] = useState(false)
  const [draft, setDraft] = useState(item.summary)
  return (
    <div className="px-3 py-2 border-b group cursor-pointer relative" style={{ borderBottom: '1px solid var(--border)', background: item.pinned ? 'var(--surface)' : undefined }}
      onMouseEnter={() => setHover(true)} onMouseLeave={() => { setHover(false); setRenaming(false); setDraft(item.summary) }}
      onClick={(e) => { if (!renaming) onAction(item) }}>
      <div className="flex items-center gap-2">
        <button
          className="text-[10px] px-1 rounded border opacity-70 hover:opacity-100"
          style={{ border: '1px solid var(--border)', background: item.pinned ? 'goldenrod' : 'var(--surface2)' }}
          title={item.pinned ? 'Unpin' : 'Pin'}
          onClick={(e) => { e.stopPropagation(); item.onPin?.(item.id) }}
        >{item.pinned ? '★' : '☆'}</button>
        <span className="inline-block px-1 rounded text-[10px] uppercase" style={{ background: 'var(--surface)', border: '1px solid var(--border)' }}>{item.type}</span>
        {!renaming && <span className="truncate flex-1" title={item.summary}>{item.summary}</span>}
        {renaming && (
          <input className="input flex-1 text-xs" value={draft} autoFocus onChange={e => setDraft(e.target.value)}
            onKeyDown={e => { if (e.key === 'Enter') { item.onRename?.(item.id, draft.trim() || 'Untitled'); setRenaming(false) } else if (e.key === 'Escape') { setRenaming(false); setDraft(item.summary) } }} />
        )}
      </div>
      <div className="mt-1 flex justify-between opacity-60 text-[10px] gap-2">
        <span>{ts}</span>
        {item.data?.url && <span className="truncate max-w-[140px]" title={item.data.url}>{item.data.url}</span>}
      </div>
      {hover && !renaming && (
        <div className="absolute right-2 top-2 flex gap-1 text-[10px]">
          <button className="btn ghost px-1" title="Rename" onClick={(e) => { e.stopPropagation(); setRenaming(true) }}>Rename</button>
          <button className="btn ghost px-1" title="Delete" onClick={(e) => { e.stopPropagation(); item.onDelete?.(item.id) }}>Del</button>
        </div>
      )}
      {renaming && (
        <div className="absolute right-2 top-2 flex gap-1 text-[10px]">
          <button className="btn ghost px-1" title="Save" onClick={(e) => { e.stopPropagation(); item.onRename?.(item.id, draft.trim() || 'Untitled'); setRenaming(false) }}>Save</button>
          <button className="btn ghost px-1" title="Cancel" onClick={(e) => { e.stopPropagation(); setRenaming(false); setDraft(item.summary) }}>Cancel</button>
        </div>
      )}
    </div>
  )
}

function groupHistory(history, filter) {
  let items = [...history]
  items.sort((a, b) => (b.pinned ? 1 : 0) - (a.pinned ? 1 : 0) || b.ts - a.ts)
  if (filter) {
    try {
      const rx = new RegExp(filter, 'i')
      items = items.filter(h => rx.test(h.summary) || (h.data && h.data.url && rx.test(h.data.url)) || rx.test(h.type))
    } catch {
      const f = filter.toLowerCase()
      items = items.filter(h => h.summary.toLowerCase().includes(f) || (h.data?.url || '').toLowerCase().includes(f) || h.type.toLowerCase().includes(f))
    }
  }
  const groupsMap = new Map()
  for (const it of items) {
    const d = new Date(it.ts)
    const dateKey = d.toISOString().slice(0, 10)
    const key = dateKey + '::' + it.session
    if (!groupsMap.has(key)) groupsMap.set(key, { key, dateKey, session: it.session, items: [] })
    groupsMap.get(key).items.push(it)
  }
  const groups = [...groupsMap.values()]
  groups.sort((a, b) => b.items[0].ts - a.items[0].ts)
  return groups.map(g => ({
    key: g.key,
    label: `${g.dateKey} • Session ${g.session?.slice(-4)}`,
    items: g.items.map(it => ({
      ...it, onPin: (id) => {

      }
    }))
  }))
}
