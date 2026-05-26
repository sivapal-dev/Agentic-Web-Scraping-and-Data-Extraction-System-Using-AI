import { useEffect, useMemo, useRef, useState } from 'react'
import Sidebar from './components/Sidebar'
import Toolbar from './components/Toolbar'
import ResultsPanel from './components/ResultsPanel'
import SettingsPanel from './components/SettingsPanel'
import CustomView from './components/CustomView'
import Onboarding from './components/Onboarding'
import TitleBar from './components/TitleBar'

const ENGINES = [
    { id: 'cheerio', label: 'Cheerio + Axios (fast, static)' },
    { id: 'cheerio-dynamic', label: 'Cheerio + Axios (crawl links)' },
    { id: 'puppeteer', label: 'Puppeteer (pagination support)' },
    { id: 'playwright', label: 'Playwright (pagination support)' },
    { id: 'crawlee', label: 'Crawlee (crawl links)' },
]

function AppModern() {
    const [activeView, setActiveView] = useState('scrape')
    const [address, setAddress] = useState('')
    const [currentUrl, setCurrentUrl] = useState('about:blank')
    const [engine, setEngine] = useState('cheerio')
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
    const [density, setDensity] = useState('cozy')
    const [theme, setTheme] = useState('system')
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
    const [historyFilter, setHistoryFilter] = useState('')
    const [aiGoal, setAiGoal] = useState('Scrape main content and media')
    const [aiPlan, setAiPlan] = useState(null)
    const [aiLoading, setAiLoading] = useState(false)
    const [aiError, setAiError] = useState('')
    const [superLoading, setSuperLoading] = useState(false)
    const [superError, setSuperError] = useState('')
    const [superResult, setSuperResult] = useState(null)

    const webviewRef = useRef(null)
    const navLockRef = useRef(false)
    const findTermRef = useRef('')
    const marksStyleInjectedRef = useRef(false)
    const previewContainerRef = useRef(null)
    const videoRef = useRef(null)
    const sessionIdRef = useRef(Date.now().toString(36))
    const webviewReadyRef = useRef(false)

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

            const runSuperAgent = async () => {
                setSuperError('')
                setSuperResult(null)
                setSuperLoading(true)
                try {
                    const res = await window.api.agentSuper({ url: currentUrl, prompt: aiGoal })
                    if (!res?.ok) throw new Error(res?.error || 'Agent failed')
                    setSuperResult(res.result)
                    addHistory({ type: 'agent', summary: 'Super agent run', data: { url: currentUrl } })
                } catch (e) {
                    setSuperError(e?.message || 'Agent failed')
                } finally {
                    setSuperLoading(false)
                }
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
        const offProgress = window.api?.onScrapeProgress?.((evt) => {
            setProgress(evt)
            if (evt?.message) setLogLines((l) => [...l.slice(-300), `[${new Date().toLocaleTimeString()}] ${evt.message}`])
        })
        const offLog = window.api?.onLog?.((line) => setLogLines((l) => [...l.slice(-300), line]))
        const offResult = window.api?.onScrapeResult?.((payload) => {
            setResults(payload)
            setLoading(false)
            setActiveView('results')
        })
        const offError = window.api?.onScrapeError?.((err) => {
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
        (async () => {
            try {
                const list = await window.api.historyList?.({ limit: 300 })
                if (Array.isArray(list)) setHistory(list)
            } catch { }
        })()
    }, [])

    const addHistory = async (entry) => {
        try {
            const saved = await window.api.historyAdd?.({ ...entry, session: sessionIdRef.current })
            if (saved) setHistory(h => [saved, ...h].slice(0, 300))
        } catch { }
    }

    useEffect(() => {
        ; (async () => {
            try {
                const saved = await window.api?.settingsGet?.()
                if (saved) {
                    if (saved.engine) setEngine(saved.engine)
                    if (saved.density) setDensity(saved.density)
                    else if (typeof saved.compact === 'boolean') setDensity(saved.compact ? 'compact' : 'cozy')
                    if (saved.theme) setTheme(saved.theme)
                    if (saved.options) setOptions(o => ({ ...o, ...saved.options, selectors: { ...o.selectors, ...(saved.options.selectors || {}) } }))
                    if (typeof saved.telemetryConsent === 'boolean') setTelemetryConsent(saved.telemetryConsent)
                    if (typeof saved.onboardingNeverShow === 'boolean') {
                        setOnboardingNeverShow(saved.onboardingNeverShow)
                        setShowOnboarding(!saved.onboardingNeverShow)
                    }
                    if (saved.searchPrefs) {
                        setCaseSensitive(!!saved.searchPrefs.caseSensitive)
                        setRegexMode(!!saved.searchPrefs.regexMode)
                        setHighlightAll(!!saved.searchPrefs.highlightAll)
                    }
                    if (saved.searchMemory && typeof saved.searchMemory === 'object') {
                        setSearchMemory(saved.searchMemory)
                    }
                } else {
                    setShowOnboarding(true)
                    setOnboardingNeverShow(false)
                }
                setSettingsLoaded(true)
            } catch { }
        })()
    }, [])

    useEffect(() => {
        if (!settingsLoaded) return
        const t = setTimeout(() => {
            window.api?.settingsSet?.({
                engine,
                density,
                theme,
                options,
                onboardingNeverShow,
                telemetryConsent,
                searchPrefs: { caseSensitive, regexMode, highlightAll },
                searchMemory
            })
        }, 300)
        return () => clearTimeout(t)
    }, [address, engine, density, theme, options, onboardingNeverShow, telemetryConsent, caseSensitive, regexMode, highlightAll, searchMemory, settingsLoaded])


    const lastLoadedRef = useRef(null)
    useEffect(() => {
        const wv = webviewRef.current
        if (!wv || !webviewReadyRef.current) return
        const normalize = (u) => {
            try { new URL(u); return u } catch { return /^\w+:\/\//.test(u) ? u : `https://${u}` }
        }
        const target = (address || '').trim()
        if (!target) return
        const normalized = normalize(target)
        if (normalized === lastLoadedRef.current) return
        if (navLockRef.current) return
        navLockRef.current = true
        try {
            if (typeof wv.loadURL === 'function') wv.loadURL(normalized)
            else wv.setAttribute('src', normalized)
            lastLoadedRef.current = normalized
            setCurrentUrl(normalized)
        } finally {
            setTimeout(() => { navLockRef.current = false }, 250)
        }
    }, [address])

    useEffect(() => {
        const wv = webviewRef.current
        if (!wv) return
        const onDidNavigate = (e) => setCurrentUrl(e.url || wv.getURL?.() || currentUrl)
        const onDidNavigateInPage = (e) => setCurrentUrl(e.url || wv.getURL?.() || currentUrl)
        const onDomReady = () => {
            webviewReadyRef.current = true
            try { const u = wv.getURL?.(); if (u) setCurrentUrl(u) } catch { }
        }
        const onDidFailLoad = (e) => {
            if (e.errorCode === -3) {
                setLogLines(l => [...l.slice(-300), `Navigation aborted (ERR_ABORTED). Site may be blocking automated access or redirecting.`])
            } else if (e.errorCode !== 0 && e.isMainFrame) {
                setLogLines(l => [...l.slice(-300), `Webview load fail: ${e.errorCode} ${e.errorDescription || e.validatedURL || ''}`])
            }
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

    const startScrape = async () => {
        if (loading) return
        setLoading(true)
        setResults({ text: [], images: [], videos: [], audio: [], hls: [], documents: [], archives: [], links: [], custom: [] })
        addHistory({ type: 'scrape', summary: `Scrape (${engine})`, data: { url: currentUrl, engine } })
        await window.api?.startScrape?.({ url: currentUrl, engine, options })
    }

    const navigate = () => {
        try {
            if (!webviewRef.current) return
            const normalize = (u) => {
                try { new URL(u); return u } catch { return /^\w+:\/\//.test(u) ? u : `https://${u}` }
            }
            const target = normalize(address.trim())
            setAddress(target)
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
            addHistory({ type: 'navigate', summary: 'Navigate', data: { url: target } })
        } catch { }
    }

    const findInPage = () => {
        try {
            const wv = webviewRef.current
            if (!wv) return
            const term = findText.trim()
            if (!term) {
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

    const ensureReady = (wv, cb) => {
        try {
            if (!wv) return
            if (wv.isLoading && wv.isLoading()) {
                const handler = () => { wv.removeEventListener('dom-ready', handler); cb() }
                wv.addEventListener('dom-ready', handler)
            } else cb()
        } catch { cb() }
    }

    const injectMarkStyles = (wv) => {
        if (marksStyleInjectedRef.current) return
        wv?.executeJavaScript?.(`(function(){ if(document.getElementById('__app_find_mark_styles')) return; const st=document.createElement('style'); st.id='__app_find_mark_styles'; st.textContent='mark.__app_find_mark__{background:#ffe58a;padding:0 2px;border-radius:2px} mark.__app_find_mark_active__{background:#fbbf24;outline:1px solid #f59e0b}'; document.head.appendChild(st); })();`)
        marksStyleInjectedRef.current = true
    }

    const buildHighlightScript = (term) => {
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
                const keys = Object.keys(next)
                if (keys.length > 50) delete next[keys[0]]
                return next
            })
        } catch { }
    }

    const openPreview = (type, url) => {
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

    useEffect(() => {
        const onKey = (e) => { if (e.key === 'Escape' && previewOpen) { e.preventDefault(); closePreview() } }
        window.addEventListener('keydown', onKey)
        return () => window.removeEventListener('keydown', onKey)
    }, [previewOpen])

    const exportCSV = () => { addHistory({ type: 'export', summary: 'Export CSV', data: {} }); window.api?.exportData?.('csv', results) }
    const exportJSON = () => { addHistory({ type: 'export', summary: 'Export JSON', data: {} }); window.api?.exportData?.('json', results) }
    const exportSQLite = () => { addHistory({ type: 'export', summary: 'Export SQLite', data: {} }); window.api?.exportData?.('sqlite', results) }

    const generateAiPlan = async () => {
        setAiError('')
        setAiLoading(true)
        setAiPlan(null)
        try {
            const res = await window.api?.agentPlan?.({
                url: currentUrl,
                goal: aiGoal,
                constraints: {
                    maxPages: options.maxPages,
                    nextSelector: options.nextSelector,
                    waitAfterLoadMs: options.waitAfterLoadMs
                }
            })
            if (!res?.ok) throw new Error(res?.error || 'Failed to get plan')
            setAiPlan(res.plan)
            addHistory({ type: 'agent', summary: 'AI plan generated', data: { url: currentUrl } })
        } catch (e) {
            setAiError(e?.message || 'AI plan failed')
        } finally {
            setAiLoading(false)
        }
    }

    const applyAiPlanAndScrape = () => {
        if (!aiPlan) return
        setEngine(aiPlan.engine || 'cheerio')
        setOptions(o => ({
            ...o,
            maxPages: aiPlan.maxPages || o.maxPages,
            waitAfterLoadMs: aiPlan.waitAfterLoadMs || o.waitAfterLoadMs,
            nextSelector: aiPlan.pagination?.nextSelector || o.nextSelector,
            pagination: aiPlan.pagination?.enabled ?? o.pagination,
            selectors: { ...o.selectors, ...(aiPlan.selectors || {}) }
        }))
        startScrape()
    }

    const runSuperAgent = async () => {
        setSuperError('')
        setSuperResult(null)
        setSuperLoading(true)
        try {
            const res = await window.api?.agentSuper?.({ url: currentUrl, prompt: aiGoal })
            if (!res?.ok) throw new Error(res?.error || 'Agent failed')
            setSuperResult(res.result)

            // Populate results from agent output
            const agentData = res.result
            const newResults = {
                text: agentData.summary ? [agentData.summary] : [],
                images: agentData.images || agentData.heuristics?.images || [],
                videos: agentData.videos || agentData.heuristics?.videos || [],
                audio: agentData.audio || agentData.heuristics?.audio || [],
                hls: agentData.hls || agentData.heuristics?.hls || [],
                documents: agentData.documents || agentData.heuristics?.documents || [],
                archives: agentData.archives || agentData.heuristics?.archives || [],
                links: agentData.links || agentData.heuristics?.links || [],
                custom: agentData.retrieved || []
            }
            setResults(newResults)

            // Save to history with full result data
            addHistory({
                type: 'agent',
                summary: `Super Agent: ${aiGoal.slice(0, 50)}`,
                data: {
                    url: currentUrl,
                    prompt: aiGoal,
                    files: agentData.files,
                    summary: agentData.summary,
                    retrievedCount: agentData.retrieved?.length || 0,
                    result: agentData
                }
            })

            // Switch to Results view
            setActiveView('results')
        } catch (e) {
            setSuperError(e?.message || 'Agent failed')
        } finally {
            setSuperLoading(false)
        }
    }

    const handleExport = (format) => {
        if (format === 'json') exportJSON()
        else if (format === 'csv') exportCSV()
        else if (format === 'sqlite') exportSQLite()
    }

    const clearAllMain = () => {
        if (loading) return
        setResults({
            text: [], images: [], videos: [], audio: [], hls: [], documents: [], archives: [], links: [], custom: []
        })
        setProgress(null)
        setLogLines(l => [...l.slice(-300), 'Cleared all results'])
    }

    const deleteHistoryItem = async (id) => {
        try { await window.api.historyDelete?.({ id }) } catch { }
        setHistory(list => list.filter(it => it.id !== id))
    }

    const clearHistory = async () => {
        const ids = history.map(h => h.id)
        for (const id of ids) {
            try { await window.api.historyDelete?.({ id }) } catch { }
        }
        setHistory([])
    }

    const handleReset = async () => {
        await window.api?.settingsReset?.()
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
    }

    const resultCounts = useMemo(() => ({
        results: Object.values(results).reduce((sum, arr) => sum + (arr?.length || 0), 0),
        custom: results.custom?.length || 0,
        history: history.length
    }), [results, history])

    const filteredHistory = useMemo(() => {
        if (!historyFilter.trim()) return history
        const f = historyFilter.toLowerCase()
        return history.filter(h =>
            h.summary?.toLowerCase().includes(f) ||
            h.type?.toLowerCase().includes(f) ||
            (h.data?.url || '').toLowerCase().includes(f)
        )
    }, [history, historyFilter])

    const groupedHistory = useMemo(() => {
        const groupsMap = new Map()
        for (const it of filteredHistory) {
            const d = new Date(it.ts)
            const dateKey = d.toISOString().slice(0, 10)
            const key = dateKey + '::' + (it.session || '')
            if (!groupsMap.has(key)) groupsMap.set(key, { key, dateKey, session: it.session, items: [] })
            groupsMap.get(key).items.push(it)
        }
        const groups = [...groupsMap.values()]
        groups.sort((a, b) => b.items[0].ts - a.items[0].ts)
        return groups
    }, [filteredHistory])

    return (
        <>
            <TitleBar />
            <div className={`app-layout density-${density}`}>
                <Sidebar
                    activeView={activeView}
                    onViewChange={setActiveView}
                    resultCounts={resultCounts}
                />

                <div className="main-content">
                    <Toolbar
                        address={address}
                        setAddress={setAddress}
                        engine={engine}
                        setEngine={setEngine}
                        onNavigate={navigate}
                        onScrape={startScrape}
                        onStop={async () => {
                            try { await window.api.stopScrape() } catch { }
                            finally { setLoading(false) }
                        }}
                        loading={loading}
                        engines={ENGINES}
                        findText={findText}
                        setFindText={setFindText}
                        onFind={findInPage}
                        onFindNext={findNext}
                        onFindPrev={findPrev}
                        onClearFind={clearFind}
                        findStats={findStats}
                        options={options}
                        setOptions={setOptions}
                    />

                    <div className="view-container">
                        {activeView === 'ai' && (
                            <div className="p-4 h-full overflow-auto" style={{ background: 'var(--surface)' }}>
                                <div className="card p-4 mb-4">
                                    <div className="flex flex-wrap gap-3 items-center mb-3">
                                        <div className="flex-1 min-w-[240px]">
                                            <div className="text-sm font-semibold" style={{ color: 'var(--fg)' }}>AI Agent (Gemini)</div>
                                            <div className="text-xs muted">Generate a scrape plan, review, then run. Plans include pagination and lazy-loading guidance.</div>
                                        </div>
                                        <input
                                            className="input flex-1 min-w-[260px]"
                                            value={aiGoal}
                                            onChange={(e) => setAiGoal(e.target.value)}
                                            placeholder="Goal, e.g., Extract product titles and images"
                                        />
                                        <button className="btn" onClick={generateAiPlan} disabled={aiLoading}>
                                            {aiLoading ? 'Planning...' : 'Generate plan'}
                                        </button>
                                        <button className="btn primary" onClick={applyAiPlanAndScrape} disabled={!aiPlan || loading}>
                                            Use plan & Scrape
                                        </button>
                                        <button className="btn secondary" onClick={runSuperAgent} disabled={superLoading}>
                                            {superLoading ? 'Running…' : 'Run Super Agent'}
                                        </button>
                                    </div>
                                    {aiError && <div className="text-sm" style={{ color: '#f87171' }}>{aiError}</div>}
                                    {superError && <div className="text-sm" style={{ color: '#f87171' }}>{superError}</div>}
                                    {aiPlan && (
                                        <div className="mt-3 grid gap-2 text-sm" style={{ color: 'var(--fg)' }}>
                                            <div className="flex flex-wrap gap-2 items-center">
                                                <span className="text-xs muted">Engine:</span>
                                                <span className="px-2 py-1 rounded" style={{ background: 'var(--surface2)', border: '1px solid var(--border)' }}>{aiPlan.engine}</span>
                                                <span className="text-xs muted">Max pages:</span>
                                                <span className="px-2 py-1 rounded" style={{ background: 'var(--surface2)', border: '1px solid var(--border)' }}>{aiPlan.maxPages}</span>
                                                {aiPlan.pagination?.nextSelector && (
                                                    <>
                                                        <span className="text-xs muted">Next selector:</span>
                                                        <span className="px-2 py-1 rounded break-all" style={{ background: 'var(--surface2)', border: '1px solid var(--border)' }}>{aiPlan.pagination.nextSelector}</span>
                                                    </>
                                                )}
                                            </div>
                                            <div>
                                                <div className="text-xs muted mb-1">Selectors</div>
                                                <div className="grid gap-1">
                                                    {Object.entries(aiPlan.selectors || {}).map(([k, v]) => (
                                                        <div key={k} className="flex gap-2 items-center">
                                                            <span className="text-xs uppercase" style={{ color: 'var(--muted)', width: 70 }}>{k}</span>
                                                            <span className="px-2 py-1 rounded flex-1 break-all" style={{ background: 'var(--surface2)', border: '1px solid var(--border)' }}>{v}</span>
                                                        </div>
                                                    ))}
                                                </div>
                                            </div>
                                            {aiPlan.notes && (
                                                <div className="text-xs muted">Notes: {aiPlan.notes}</div>
                                            )}
                                            <div className="text-xs muted">
                                                Pagination/Lazy-load: Uses max pages = {aiPlan.maxPages || options.maxPages}. If lazy loading is detected, the agent will suggest waitAfterLoad and next selectors to scroll/click for more content.
                                            </div>
                                        </div>
                                    )}
                                    {superResult && (
                                        <div className="mt-3 grid gap-2 text-sm" style={{ color: 'var(--fg)' }}>
                                            <div className="flex items-center justify-between">
                                                <div className="text-xs muted">Super Agent Summary</div>
                                                {superResult.files && (
                                                    <div className="flex gap-2">
                                                        <button
                                                            className="btn btn-sm"
                                                            onClick={async () => {
                                                                const res = await window.api.saveFile({
                                                                    sourcePath: superResult.files.json,
                                                                    defaultName: 'super_agent_result.json',
                                                                    filters: [{ name: 'JSON', extensions: ['json'] }]
                                                                })
                                                                if (res?.ok) setLogLines(l => [...l, `Saved JSON to ${res.filePath}`])
                                                            }}
                                                            title="Download JSON file"
                                                        >
                                                            &#128190; JSON
                                                        </button>
                                                        <button
                                                            className="btn btn-sm"
                                                            onClick={async () => {
                                                                const res = await window.api.saveFile({
                                                                    sourcePath: superResult.files.csv,
                                                                    defaultName: 'super_agent_result.csv',
                                                                    filters: [{ name: 'CSV', extensions: ['csv'] }]
                                                                })
                                                                if (res?.ok) setLogLines(l => [...l, `Saved CSV to ${res.filePath}`])
                                                            }}
                                                            title="Download CSV file"
                                                        >
                                                            &#128190; CSV
                                                        </button>
                                                    </div>
                                                )}
                                            </div>
                                            <pre style={{ whiteSpace: 'pre-wrap', background: 'var(--surface2)', border: '1px solid var(--border)', padding: '0.75rem', borderRadius: '8px', maxHeight: '260px', overflow: 'auto' }}>
                                                {superResult.summary}
                                            </pre>
                                            <div className="text-xs muted">Retrieved snippets: {superResult.retrieved?.length || 0}</div>
                                        </div>
                                    )}
                                </div>
                            </div>
                        )}

                        {activeView === 'scrape' && (
                            <div className="webview-container">
                                <div className="webview-header">
                                    <div className="webview-url">{currentUrl}</div>
                                    <div className="text-xs muted">
                                        {loading ? 'Scraping...' : progress?.message || 'Ready'}
                                    </div>
                                </div>
                                <div className="webview-content">
                                    <webview
                                        ref={webviewRef}
                                        src={currentUrl}
                                        style={{ display: 'inline-flex', width: '100%', height: '100%' }}
                                        useragent="Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36"
                                        partition="persist:webview"
                                        allowpopups="true"
                                    ></webview>
                                </div>
                            </div>
                        )}

                        {activeView === 'results' && (
                            <ResultsPanel
                                results={results}
                                onPreview={openPreview}
                                onDownload={(items) => window.api.downloadMedia(items)}
                                onExport={handleExport}
                                onClearAll={clearAllMain}
                                loading={loading}
                            />
                        )}

                        {activeView === 'custom' && (
                            <div style={{ padding: '1.5rem', overflow: 'auto' }}>
                                <CustomView
                                    items={results.custom || []}
                                    options={options}
                                    setOptions={setOptions}
                                    updateCustomSelector={(idx, patch) => {
                                        setOptions(o => {
                                            const list = [...(o.customSelectors || [])]
                                            if (!list[idx]) return o
                                            list[idx] = { ...list[idx], ...patch }
                                            return { ...o, customSelectors: list }
                                        })
                                    }}
                                    duplicateCustomSelector={(idx) => {
                                        setOptions(o => {
                                            const list = [...(o.customSelectors || [])]
                                            const target = list[idx]
                                            if (!target) return o
                                            list.splice(idx + 1, 0, { ...target, label: target.label + '_copy' })
                                            return { ...o, customSelectors: list }
                                        })
                                    }}
                                    removeCustomSelector={(idx) => {
                                        setOptions(o => ({ ...o, customSelectors: (o.customSelectors || []).filter((_, i) => i !== idx) }))
                                    }}
                                    detectDomainPreset={() => { }}
                                    startPicker={() => { }}
                                    stopPicker={() => { }}
                                    exportCustom={(format) => {
                                        const items = (results.custom || []).map(c => ({ ...c }))
                                        if (!items.length) return
                                        window.api.exportCustom(format, items)
                                    }}
                                    runScrape={startScrape}
                                    goBack={() => setActiveView('scrape')}
                                    loading={loading}
                                    currentUrl={currentUrl}
                                />
                            </div>
                        )}

                        {activeView === 'settings' && (
                            <SettingsPanel
                                options={options}
                                setOptions={setOptions}
                                density={density}
                                setDensity={setDensity}
                                theme={theme}
                                setTheme={setTheme}
                                onReset={handleReset}
                            />
                        )}

                        {activeView === 'history' && (
                            <div className="p-4 h-full overflow-auto" style={{ background: 'var(--surface)' }}>
                                <div className="flex items-center gap-3 mb-4">
                                    <div className="flex-1">
                                        <h2 style={{ margin: 0, color: 'var(--fg)', fontWeight: 700 }}>History</h2>
                                        <div className="text-sm muted">Recent actions this session</div>
                                    </div>
                                    <input
                                        className="input w-64"
                                        placeholder="Filter history..."
                                        value={historyFilter}
                                        onChange={(e) => setHistoryFilter(e.target.value)}
                                    />
                                    <button className="btn ghost" onClick={clearHistory}>Clear All</button>
                                </div>
                                {groupedHistory.length === 0 && (
                                    <div className="results-empty" style={{ minHeight: '200px' }}>
                                        <div className="empty-icon">📭</div>
                                        <div className="empty-title">No history yet</div>
                                        <div className="empty-subtitle">Actions will appear here after you navigate or scrape.</div>
                                    </div>
                                )}
                                {groupedHistory.map(group => (
                                    <div key={group.key} className="mb-4 card" style={{ padding: '0.75rem' }}>
                                        <div className="flex items-center justify-between mb-2" style={{ borderBottom: '1px solid var(--border)', paddingBottom: '0.5rem' }}>
                                            <div className="text-sm font-semibold" style={{ color: 'var(--fg)' }}>{group.dateKey} • Session {group.session?.slice(-4) || '—'}</div>
                                            <div className="text-xs muted">{group.items.length} item(s)</div>
                                        </div>
                                        <div className="space-y-2">
                                            {group.items.map(item => (
                                                <div key={item.id} className="result-item" style={{ padding: '0.75rem' }}>
                                                    <div className="flex items-center gap-2 flex-1">
                                                        <span className="status-dot active" />
                                                        <span className="text-[11px] uppercase" style={{ color: 'var(--muted)' }}>{item.type}</span>
                                                        <span className="flex-1" style={{ color: 'var(--fg)' }}>{item.summary}</span>
                                                        {item.data?.url && (
                                                            <span className="text-xs muted truncate max-w-[220px]" title={item.data.url}>{item.data.url}</span>
                                                        )}
                                                    </div>
                                                    <div className="flex items-center gap-2">
                                                        {item.type === 'navigate' && item.data?.url && (
                                                            <button className="btn-icon" title="Reopen" onClick={() => { setAddress(item.data.url); setCurrentUrl(item.data.url); navigate() }}>↩</button>
                                                        )}
                                                        {item.type === 'agent' && item.data && (
                                                            <button className="btn-icon" title="View agent result" onClick={() => {
                                                                const res = item.data.result || {}
                                                                setSuperResult(res)
                                                                setAiGoal(item.data.prompt || '')
                                                                setResults({
                                                                    text: res.summary ? [res.summary] : [],
                                                                    images: res.images || res.heuristics?.images || [],
                                                                    videos: res.videos || res.heuristics?.videos || [],
                                                                    audio: res.audio || res.heuristics?.audio || [],
                                                                    hls: res.hls || res.heuristics?.hls || [],
                                                                    documents: res.documents || res.heuristics?.documents || [],
                                                                    archives: res.archives || res.heuristics?.archives || [],
                                                                    links: res.links || res.heuristics?.links || [],
                                                                    custom: res.retrieved || []
                                                                })
                                                                setActiveView('results')
                                                            }}>👁️</button>
                                                        )}
                                                        {item.data?.files && (
                                                            <>
                                                                <button className="btn-icon" title="Download JSON" onClick={async () => {
                                                                    const res = await window.api.saveFile({
                                                                        sourcePath: item.data.files.json,
                                                                        defaultName: 'agent_result.json',
                                                                        filters: [{ name: 'JSON', extensions: ['json'] }]
                                                                    })
                                                                    if (res?.ok) setLogLines(l => [...l, `Saved JSON to ${res.filePath}`])
                                                                }}>💾</button>
                                                                <button className="btn-icon" title="Download CSV" onClick={async () => {
                                                                    const res = await window.api.saveFile({
                                                                        sourcePath: item.data.files.csv,
                                                                        defaultName: 'agent_result.csv',
                                                                        filters: [{ name: 'CSV', extensions: ['csv'] }]
                                                                    })
                                                                    if (res?.ok) setLogLines(l => [...l, `Saved CSV to ${res.filePath}`])
                                                                }}>📊</button>
                                                            </>
                                                        )}
                                                        <button className="btn-icon" title="Delete" onClick={() => deleteHistoryItem(item.id)}>🗑</button>
                                                    </div>
                                                </div>
                                            ))}
                                        </div>
                                    </div>
                                ))}
                            </div>
                        )}
                    </div>
                </div>
            </div>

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
                                    HLS playback isn't enabled yet. Use "Open External" or download.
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
        </>
    )
}

export default AppModern
