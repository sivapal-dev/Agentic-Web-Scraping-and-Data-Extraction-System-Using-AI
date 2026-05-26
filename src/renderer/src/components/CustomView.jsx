import { useMemo, useState } from 'react'

export default function CustomView({
    items = [],
    options,
    setOptions,
    updateCustomSelector,
    duplicateCustomSelector,
    removeCustomSelector,
    detectDomainPreset,
    startPicker,
    stopPicker,
    exportCustom,
    runScrape,
    goBack,
    loading,
    currentUrl
}) {
    const [filter, setFilter] = useState('')
    const [showHtml, setShowHtml] = useState(false)
    const [expanded, setExpanded] = useState(null)
    const [sort, setSort] = useState({ key: 'index', dir: 'asc' })
    const [showCsvPreview, setShowCsvPreview] = useState(false)

    const toggleSort = (key) => {
        setSort(s => {
            if (s.key === key) {
                return { key, dir: s.dir === 'asc' ? 'desc' : 'asc' }
            }
            return { key, dir: 'asc' }
        })
    }

    const filtered = useMemo(() => {
        let base = items
        if (filter.trim()) {
            try {
                const rx = new RegExp(filter, 'i')
                base = base.filter(i => rx.test(i.text || '') || rx.test(i.link || '') || rx.test(i.label || '') || rx.test(i.selector || ''))
            } catch {
                const f = filter.toLowerCase()
                base = base.filter(i => (i.text || '').toLowerCase().includes(f) || (i.link || '').toLowerCase().includes(f) || (i.label || '').toLowerCase().includes(f) || (i.selector || '').toLowerCase().includes(f))
            }
        }
        const dirMul = sort.dir === 'asc' ? 1 : -1
        const sorted = [...base].sort((a, b) => {
            if (sort.key === 'index') return dirMul * (a.__idx - b.__idx)
            const av = (a[sort.key] || '').toString().toLowerCase()
            const bv = (b[sort.key] || '').toString().toLowerCase()
            if (av < bv) return -1 * dirMul
            if (av > bv) return 1 * dirMul
            return 0
        })
        return sorted
    }, [items, filter, sort])

    const itemsWithIndex = useMemo(() => items.map((it, i) => ({ ...it, __idx: i })), [items])

    return (
        <div className="h-full flex flex-col">
            <header className="p-3 flex flex-wrap gap-2 items-center" style={{ borderBottom: '1px solid var(--border)', background: 'var(--surface2)' }}>
                <div className="text-sm font-semibold">Custom Workspace</div>
                <div className="text-xs muted">URL: {currentUrl}</div>
                <div className="flex items-center gap-2 ml-auto flex-wrap">
                    <input className="input w-40" placeholder="Filter (regex ok)" value={filter} onChange={e => setFilter(e.target.value)} />
                    <button className="btn" onClick={() => setShowCsvPreview(s => !s)}>{showCsvPreview ? 'Hide CSV' : 'CSV Preview'}</button>
                    <button className="btn" onClick={() => runScrape()} disabled={loading}>{loading ? 'Scraping...' : 'Rescrape'}</button>
                    <div className="relative group">
                        <button className="btn">Export ▾</button>
                        <div className="absolute hidden group-hover:block right-0 mt-2 w-40 card p-1 z-50">
                            <button className="btn w-full mb-1" onClick={() => exportCustom('json')}>JSON</button>
                            <button className="btn w-full mb-1" onClick={() => exportCustom('csv')}>CSV</button>
                            <button className="btn w-full" onClick={() => exportCustom('sqlite')}>SQLite</button>
                        </div>
                    </div>
                    <button className="btn" onClick={() => setShowHtml(s => !s)}>{showHtml ? 'Hide HTML' : 'Show HTML'}</button>
                    <button className="btn" onClick={startPicker}>Pick</button>
                    <button className="btn" onClick={stopPicker}>Stop</button>
                    <button className="btn" onClick={detectDomainPreset}>Preset</button>
                </div>
            </header>
            <div className="flex-1 min-h-0 grid grid-cols-1 xl:grid-cols-3 overflow-hidden">
                <aside className="p-3 text-xs space-y-3 overflow-auto" style={{ borderRight: '1px solid var(--border)', background: 'var(--surface)' }}>
                    <div className="flex items-center justify-between mb-1">
                        <div className="font-semibold text-sm">Selectors</div>
                        <button className="btn px-2" onClick={() => setOptions(o => ({ ...o, customSelectors: [...(o.customSelectors || []), { label: 'label', selector: '', enabled: true }] }))}>Add</button>
                    </div>
                    <div className="space-y-2">
                        {(options.customSelectors || []).map((c, idx) => (
                            <div key={idx} className="p-2 rounded border" style={{ border: '1px solid var(--border)', background: 'var(--surface2)' }}>
                                <div className="flex gap-2 mb-1">
                                    <input className="input w-24" value={c.label} onChange={e => updateCustomSelector(idx, { label: e.target.value })} />
                                    <label className="flex items-center gap-1 text-[10px]"><input type="checkbox" checked={c.enabled !== false} onChange={e => updateCustomSelector(idx, { enabled: e.target.checked })} /> on</label>
                                    <label className="flex items-center gap-1 text-[10px]" title="Deep: also extract nested text/images/videos inside this element"><input type="checkbox" checked={!!c.deep} onChange={e => updateCustomSelector(idx, { deep: e.target.checked })} /> deep</label>
                                </div>
                                <input className="input w-full mb-1" value={c.selector} onChange={e => updateCustomSelector(idx, { selector: e.target.value })} placeholder="CSS selector" />
                                <div className="flex gap-1">
                                    <button className="btn ghost px-2" onClick={() => duplicateCustomSelector(idx)} title="Duplicate">⧉</button>
                                    <button className="btn ghost px-2" onClick={() => removeCustomSelector(idx)} title="Remove">×</button>
                                </div>
                            </div>
                        ))}
                        {!options.customSelectors?.length && <div className="muted">No custom selectors yet. Add or Pick an element.</div>}
                    </div>
                </aside>
                <div className="xl:col-span-2 overflow-auto flex flex-col">
                    {showCsvPreview && (
                        <div className="p-2 text-[10px] font-mono border-b" style={{ borderBottom: '1px solid var(--border)', background: 'var(--surface2)' }}>
                            {(() => {
                                if (!filtered.length) return '—'
                                const cols = ['label', 'selector', 'tag', 'text', 'link', 'images']
                                const escape = (v) => {
                                    if (v == null) return ''
                                    const s = String(v).replace(/"/g, '""')
                                    return `"${s}"`
                                }
                                const rows = [cols.map(c => `"${c}"`).join(',')]
                                for (const it of filtered.slice(0, 200)) {
                                    rows.push(cols.map(c => c === 'images' ? escape((it.images || []).join('|')) : escape(it[c] || '')).join(','))
                                }
                                if (filtered.length > 200) rows.push(`"... ${filtered.length - 200} more rows ..."`)
                                return rows.join('\n')
                            })()}
                        </div>
                    )}
                    <table className="min-w-full text-xs">
                        <thead>
                            <tr style={{ background: 'var(--surface2)' }}>
                                <th className="px-2 py-2 text-left cursor-pointer" onClick={() => toggleSort('index')}># {sort.key === 'index' && (sort.dir === 'asc' ? '▲' : '▼')}</th>
                                <th className="px-2 py-2 text-left cursor-pointer" onClick={() => toggleSort('label')}>Label {sort.key === 'label' && (sort.dir === 'asc' ? '▲' : '▼')}</th>
                                <th className="px-2 py-2 text-left cursor-pointer" onClick={() => toggleSort('selector')}>Selector {sort.key === 'selector' && (sort.dir === 'asc' ? '▲' : '▼')}</th>
                                <th className="px-2 py-2 text-left cursor-pointer" onClick={() => toggleSort('tag')}>Tag {sort.key === 'tag' && (sort.dir === 'asc' ? '▲' : '▼')}</th>
                                <th className="px-2 py-2 text-left cursor-pointer" onClick={() => toggleSort('text')}>Text {sort.key === 'text' && (sort.dir === 'asc' ? '▲' : '▼')}</th>
                                <th className="px-2 py-2 text-left cursor-pointer" onClick={() => toggleSort('link')}>Link {sort.key === 'link' && (sort.dir === 'asc' ? '▲' : '▼')}</th>
                                <th className="px-2 py-2 text-left">Images</th>
                                {showHtml && <th className="px-2 py-2 text-left">HTML</th>}
                            </tr>
                        </thead>
                        <tbody>
                            {filtered.map((it, i) => (
                                <tr key={i} style={{ borderBottom: '1px solid var(--border)' }} className="align-top">
                                    <td className="px-2 py-2 muted">{i + 1}</td>
                                    <td className="px-2 py-2 whitespace-nowrap">{it.label || ''}</td>
                                    <td className="px-2 py-2 break-all max-w-[220px]">{it.selector}</td>
                                    <td className="px-2 py-2">{it.tag}</td>
                                    <td className="px-2 py-2 break-all max-w-[340px]">{(it.text || '').slice(0, 400)}</td>
                                    <td className="px-2 py-2 break-all max-w-[260px]">{it.link && <a href={it.link} onClick={(e) => { e.preventDefault(); window.api.openExternal?.(it.link) }}>{it.link}</a>}</td>
                                    <td className="px-2 py-2">{it.images?.length || 0}</td>
                                    {showHtml && <td className="px-2 py-2 text-[10px] break-all max-w-[480px]">
                                        {expanded === i ? it.html : (it.html || '').slice(0, 160)}
                                        {(it.html || '').length > 160 && <button className="btn ghost px-1 ml-1" onClick={() => setExpanded(expanded === i ? null : i)}>{expanded === i ? 'Less' : 'More'}</button>}
                                    </td>}
                                </tr>
                            ))}
                            {!filtered.length && (
                                <tr><td colSpan={showHtml ? 8 : 7} className="px-3 py-6 text-center muted">No matches</td></tr>
                            )}
                        </tbody>
                    </table>
                </div>
            </div>
        </div>
    )
}