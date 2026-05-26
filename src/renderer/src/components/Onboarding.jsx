import { useState, useEffect, useRef } from 'react'


const strokeCommon = {
    strokeLinecap: 'round', strokeLinejoin: 'round', fill: 'none'
}
function Illu1(props) {
    return (
        <svg width={240} height={200} viewBox="0 0 240 200" {...props} {...strokeCommon} stroke="#6366f1" strokeWidth={2}>
            <rect x={6} y={6} width={228} height={188} rx={12} stroke="#334155" strokeWidth={2.5} />
            <rect x={26} y={34} width={188} height={36} rx={6} strokeDasharray="4 6" />
            <rect x={26} y={86} width={118} height={20} rx={4} />
            <rect x={26} y={114} width={148} height={20} rx={4} opacity={0.7} />
            <rect x={26} y={142} width={96} height={20} rx={4} opacity={0.4} />
            <circle cx={206} cy={142} r={16} />
            <path d="M200 142h12l-6-8m0 8v8" />
            <text x={24} y={24} fontSize={10} fill="#64748b" fontFamily="system-ui,Segoe UI,Arial">Static + Dynamic</text>
        </svg>
    )
}
function Illu2(props) {
    return (
        <svg width={240} height={200} viewBox="0 0 240 200" {...props} {...strokeCommon} stroke="#10b981" strokeWidth={2}>
            <rect x={10} y={10} width={220} height={180} rx={14} stroke="#1e293b" strokeWidth={2.5} />
            <path d="M40 52h160M40 76h105M40 100h145M40 124h80M40 148h132" strokeDasharray="3 8" />
            <rect x={58} y={36} width={40} height={8} rx={4} fill="#10b981" stroke="none" />
            <circle cx={200} cy={148} r={18} />
            <path d="M192 148l6 6 10-12" />
            <text x={24} y={30} fontSize={10} fill="#64748b" fontFamily="system-ui,Segoe UI,Arial">Scrolling & Pagination</text>
        </svg>
    )
}
function Illu3(props) {
    return (
        <svg width={240} height={200} viewBox="0 0 240 200" {...props} {...strokeCommon} stroke="#f59e0b" strokeWidth={2}>
            <rect x={8} y={8} width={224} height={184} rx={12} stroke="#334155" strokeWidth={2.5} />
            <rect x={32} y={42} width={176} height={34} rx={6} />
            <path d="M48 54h40M48 64h62" opacity={0.7} />
            <rect x={32} y={90} width={120} height={24} rx={4} strokeDasharray="4 6" />
            <rect x={32} y={122} width={96} height={24} rx={4} opacity={0.6} />
            <rect x={136} y={90} width={72} height={56} rx={8} />
            <path d="M148 116l14 14 22-30" />
            <text x={24} y={28} fontSize={10} fill="#64748b" fontFamily="system-ui,Segoe UI,Arial">Export & Download</text>
        </svg>
    )
}

const baseSlides = [
    {
        title: 'Welcome to Universal Scraper',
        subtitle: 'One desktop tool – static & dynamic site extraction',
        artComponent: Illu1,
        points: [
            'Cheerio fast static parsing',
            'Multi‑page crawl (same origin)',
            'Headless dynamic engines'
        ]
    },
    {
        title: 'Handle Dynamic Content',
        subtitle: 'Infinite scroll & pagination with real browsers',
        artComponent: Illu2,
        points: [
            'Puppeteer & Playwright engines',
            'Scroll automation + next link follow',
            'Lazy media & HLS detection'
        ]
    },
    {
        title: 'Export & Download',
        subtitle: 'Save everything you capture – your format, your way',
        artComponent: Illu3,
        points: [
            'CSV • JSON • SQLite',
            'Bulk & ZIP media download',
            'Inline preview for images/video/PDF'
        ]
    }
]

const consentSlide = {
    title: 'Privacy & Telemetry',
    subtitle: 'Help us improve anonymously (optional)',
    artComponent: Illu3,
    points: [
        'Anonymous feature usage counts',
        'No page content or URLs stored',
        'Toggle anytime in Settings'
    ],
    consent: true
}

export default function Onboarding({ onFinish, onNeverShowAgain, enableConsent = true, initialConsent = false, onConsentChange }) {
    const mergedSlides = enableConsent ? [...baseSlides, consentSlide] : baseSlides
    const [i, setI] = useState(0)
    const [consent, setConsent] = useState(initialConsent)
    const [animDir, setAnimDir] = useState(0)
    const prevIndexRef = useRef(0)
    const timerRef = useRef(null)

    const next = () => setI((x) => Math.min(x + 1, mergedSlides.length - 1))
    const prev = () => setI((x) => Math.max(x - 1, 0))

    useEffect(() => {
        if (i === mergedSlides.length - 1 && mergedSlides[i].consent) return
        timerRef.current && clearInterval(timerRef.current)
        timerRef.current = setInterval(() => {
            setAnimDir(1)
            setI((x) => (x + 1) % mergedSlides.length)
        }, 6000)
        return () => timerRef.current && clearInterval(timerRef.current)
    }, [i, mergedSlides.length])

    useEffect(() => {
        const onKey = (e) => {
            if (e.key === 'Escape') { e.preventDefault(); onFinish?.() }
            else if (e.key === 'ArrowRight') { e.preventDefault(); setAnimDir(1); next() }
            else if (e.key === 'ArrowLeft') { e.preventDefault(); setAnimDir(-1); prev() }
        }
        window.addEventListener('keydown', onKey)
        return () => window.removeEventListener('keydown', onKey)
    }, [])

    useEffect(() => {
        setAnimDir(i > prevIndexRef.current ? 1 : -1)
        prevIndexRef.current = i
    }, [i])

    const s = mergedSlides[i]
    const handleFinish = () => {
        onConsentChange?.(consent)
        onFinish?.()
    }
    const handleNeverShow = () => {
        onConsentChange?.(consent)
        onNeverShowAgain?.()
    }

    return (
        <div className="fixed inset-0 flex items-center justify-center p-6 bg-[rgba(0,0,0,0.75)] z-[500]" style={{ backdropFilter: 'blur(4px)' }}>
            <div className="w-full max-w-3xl card overflow-hidden flex flex-col shadow-xl" style={{ background: 'var(--surface2)' }}>
                <div className="flex flex-col md:flex-row">
                    <div className="flex-1 p-8 flex flex-col gap-5 relative" style={{ minHeight: 340 }}>
                        <div className="relative flex-1">
                            <div key={i} className={`absolute inset-0 transition-opacity duration-500 ease-out ${animDir !== 0 ? 'animate-fade-slide' : ''}`} data-dir={animDir} style={{ animation: 'fadeSlide 500ms' }}>
                                <h1 className="text-2xl font-bold mb-1 leading-tight">{s.title}</h1>
                                <p className="text-sm muted tracking-wide mb-4">{s.subtitle}</p>
                                <ul className="space-y-2 text-sm mb-4">
                                    {s.points.map((p) => (
                                        <li key={p} className="flex items-start gap-2">
                                            <span className="inline-block w-1.5 h-1.5 mt-1 rounded-full" style={{ background: 'var(--accent, #6366f1)' }} />
                                            <span>{p}</span>
                                        </li>
                                    ))}
                                </ul>
                                {s.consent && (
                                    <div className="mt-3 p-3 rounded-md text-xs flex items-start gap-3" style={{ background: 'var(--surface)' }}>
                                        <input id="telemetry-opt" type="checkbox" className="mt-0.5" checked={consent} onChange={(e) => setConsent(e.target.checked)} />
                                        <label htmlFor="telemetry-opt" className="leading-relaxed select-none cursor-pointer">
                                            Share anonymous usage totals (feature counts) to help prioritize improvements. No HTML content, URLs, or personal data are collected.
                                        </label>
                                    </div>
                                )}
                            </div>
                        </div>
                        <div className="flex flex-wrap items-center gap-3 mt-auto relative z-10">
                            <div className="flex gap-1">
                                {mergedSlides.map((_, idx) => (
                                    <button
                                        key={idx}
                                        onClick={() => { setAnimDir(idx > i ? 1 : -1); setI(idx) }}
                                        aria-label={`Go to slide ${idx + 1}`}
                                        className={`w-2.5 h-2.5 rounded-full ${idx === i ? 'bg-[var(--accent,#6366f1)]' : 'bg-[var(--border)] hover:bg-[var(--accent,#6366f1)]/50 transition-colors'}`}
                                    />
                                ))}
                            </div>
                            <div className="ml-auto flex gap-2">
                                {i > 0 && (
                                    <button className="btn subtle" onClick={() => { setAnimDir(-1); prev() }}>← Prev</button>
                                )}
                                {i < mergedSlides.length - 1 && (
                                    <button className="btn subtle" onClick={() => { setAnimDir(1); next() }}>Next →</button>
                                )}
                                {i === mergedSlides.length - 1 && (
                                    <button className="btn primary" onClick={handleFinish}>Get Started</button>
                                )}
                                <button className="btn ghost" onClick={handleFinish}>Skip</button>
                                <button className="btn subtle" title="Do not show this onboarding automatically again" onClick={handleNeverShow}>Don't show again</button>
                            </div>
                        </div>
                    </div>
                    <div className="w-full md:w-80 p-6 flex items-center justify-center bg-gradient-to-b from-[var(--surface)] to-[var(--surface3,#0f172a)]">
                        {s.artComponent ? <s.artComponent className="max-w-full h-auto drop-shadow-md transition-all duration-500" /> : (
                            <div className="text-xs muted">(no art)</div>
                        )}
                    </div>
                </div>
                <div className="px-6 py-3 text-[11px] tracking-wide uppercase font-medium flex items-center gap-4" style={{ borderTop: '1px solid var(--border)', background: 'var(--surface)' }}>
                    <span className="muted">Universal Scraper</span>
                    <span className="muted">v1</span>
                    <span className="muted">Esc to skip • ← / → to navigate</span>
                    {s.consent && <span className="muted">Consent optional</span>}
                </div>
            </div>
        </div>
    )
}


if (typeof document !== 'undefined' && !document.getElementById('onboarding-anim-styles')) {
    const style = document.createElement('style')
    style.id = 'onboarding-anim-styles'
    style.textContent = `@keyframes fadeSlide{0%{opacity:0;transform:translateX(var(--from,20px));}100%{opacity:1;transform:translateX(0)}}`;
    document.head.appendChild(style)
}