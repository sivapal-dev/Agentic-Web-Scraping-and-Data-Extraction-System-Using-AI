import { useState, useMemo } from 'react'

const TABS = [
    { id: 'text', label: 'Text', icon: '📝' },
    { id: 'images', label: 'Images', icon: '🖼️' },
    { id: 'videos', label: 'Videos', icon: '🎥' },
    { id: 'audio', label: 'Audio', icon: '🔊' },
    { id: 'hls', label: 'HLS', icon: '📡' },
    { id: 'documents', label: 'Documents', icon: '📄' },
    { id: 'archives', label: 'Archives', icon: '📦' },
    { id: 'links', label: 'Links', icon: '🔗' }
]

export default function ResultsPanel({
    results = {},
    onPreview,
    onDownload,
    onExport,
    onClearAll,
    loading
}) {
    const [activeTab, setActiveTab] = useState('text')
    const [searchFilter, setSearchFilter] = useState('')

    const tabData = useMemo(() => ({
        text: results.text || [],
        images: results.images || [],
        videos: results.videos || [],
        audio: results.audio || [],
        hls: results.hls || [],
        documents: results.documents || [],
        archives: results.archives || [],
        links: results.links || []
    }), [results])

    const currentItems = tabData[activeTab] || []

    const filteredItems = useMemo(() => {
        if (!searchFilter.trim()) return currentItems
        const query = searchFilter.toLowerCase()
        return currentItems.filter(item => {
            const str = typeof item === 'string' ? item : JSON.stringify(item)
            return str.toLowerCase().includes(query)
        })
    }, [currentItems, searchFilter])

    const totalCount = Object.values(tabData).reduce((sum, arr) => sum + arr.length, 0)

    return (
        <div className="results-panel">
            <div className="results-header">
                <div className="results-header-top">
                    <h2 className="results-title">Results</h2>
                    <div className="results-stats">
                        <span className="stat-badge">{totalCount} total items</span>
                    </div>
                    <div className="results-actions">
                        <div className="dropdown">
                            <button className="btn btn-secondary">
                                Export ▾
                            </button>
                            <div className="dropdown-menu">
                                <button className="dropdown-item" onClick={() => onExport('json')}>
                                    Export as JSON
                                </button>
                                <button className="dropdown-item" onClick={() => onExport('csv')}>
                                    Export as CSV
                                </button>
                                <button className="dropdown-item" onClick={() => onExport('sqlite')}>
                                    Export as SQLite
                                </button>
                            </div>
                        </div>
                        <button className="btn btn-ghost" onClick={onClearAll} disabled={loading}>
                            Clear All
                        </button>
                    </div>
                </div>

                <div className="results-tabs">
                    {TABS.map(tab => {
                        const count = tabData[tab.id]?.length || 0
                        return (
                            <button
                                key={tab.id}
                                className={`results-tab ${activeTab === tab.id ? 'results-tab-active' : ''}`}
                                onClick={() => setActiveTab(tab.id)}
                            >
                                <span className="results-tab-icon">{tab.icon}</span>
                                <span className="results-tab-label">{tab.label}</span>
                                <span className="results-tab-count">{count}</span>
                            </button>
                        )
                    })}
                </div>

                <div className="results-search">
                    <input
                        className="input input-filter"
                        placeholder="Filter results..."
                        value={searchFilter}
                        onChange={(e) => setSearchFilter(e.target.value)}
                    />
                </div>
            </div>

            <div className="results-content">
                {filteredItems.length === 0 ? (
                    <div className="results-empty">
                        <div className="empty-icon">📭</div>
                        <div className="empty-title">
                            {currentItems.length === 0 ? 'No results yet' : 'No matches found'}
                        </div>
                        <div className="empty-subtitle">
                            {currentItems.length === 0
                                ? 'Run a scrape to see results here'
                                : 'Try adjusting your filter'}
                        </div>
                    </div>
                ) : (
                    <ResultsTable
                        items={filteredItems}
                        type={activeTab}
                        onPreview={onPreview}
                        onDownload={onDownload}
                    />
                )}
            </div>
        </div>
    )
}

function ResultsTable({ items, type, onPreview, onDownload }) {
    if (type === 'custom') {
        return (
            <div className="results-table-wrapper">
                <table className="results-table">
                    <thead>
                        <tr>
                            <th className="col-index">#</th>
                            <th className="col-tag">Tag</th>
                            <th className="col-text">Text</th>
                            <th className="col-link">Link</th>
                            <th className="col-images">Images</th>
                        </tr>
                    </thead>
                    <tbody>
                        {items.map((obj, idx) => (
                            <tr key={idx}>
                                <td className="col-index">{idx + 1}</td>
                                <td className="col-tag">{obj.tag}</td>
                                <td className="col-text">{obj.text}</td>
                                <td className="col-link">
                                    {obj.link && (
                                        <a href={obj.link} onClick={(e) => {
                                            e.preventDefault()
                                            window.api.openExternal?.(obj.link)
                                        }}>
                                            {obj.link}
                                        </a>
                                    )}
                                </td>
                                <td className="col-images">
                                    {obj.images?.length ? (
                                        <div className="image-thumbs">
                                            {obj.images.slice(0, 3).map((u, i) => (
                                                <img
                                                    key={i}
                                                    src={u}
                                                    alt="thumb"
                                                    className="thumb"
                                                    onClick={() => onPreview('images', u)}
                                                />
                                            ))}
                                            {obj.images.length > 3 && (
                                                <span className="thumb-more">+{obj.images.length - 3}</span>
                                            )}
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
        <div className="results-list">
            {items.map((val, idx) => {
                const value = typeof val === 'string' ? val : JSON.stringify(val)
                const isMedia = ['images', 'videos', 'audio', 'documents', 'hls'].includes(type)

                return (
                    <div key={idx} className="result-item">
                        <div className="result-item-index">{idx + 1}</div>
                        <div className="result-item-content">
                            {type === 'images' && (
                                <img
                                    src={value}
                                    alt="preview"
                                    className="result-item-preview"
                                    onClick={() => onPreview(type, value)}
                                />
                            )}
                            <div className="result-item-text">{value}</div>
                        </div>
                        <div className="result-item-actions">
                            {type === 'links' && (
                                <button
                                    className="btn-icon"
                                    title="Copy"
                                    onClick={async () => {
                                        try {
                                            if (navigator?.clipboard?.writeText) {
                                                await navigator.clipboard.writeText(value)
                                            } else {
                                                const ta = document.createElement('textarea')
                                                ta.value = value
                                                ta.style.position = 'fixed'
                                                ta.style.left = '-9999px'
                                                document.body.appendChild(ta)
                                                ta.select()
                                                try { document.execCommand('copy') } catch { }
                                                document.body.removeChild(ta)
                                            }
                                        } catch { }
                                    }}
                                >
                                    📋
                                </button>
                            )}
                            {isMedia && (
                                <>
                                    <button
                                        className="btn-icon"
                                        title="Preview"
                                        onClick={() => onPreview(type, value)}
                                    >
                                        👁️
                                    </button>
                                    <button
                                        className="btn-icon"
                                        title="Download"
                                        onClick={() => {
                                            const singular = type === 'images' ? 'image' :
                                                type === 'videos' ? 'video' :
                                                    type === 'documents' ? 'document' :
                                                        type === 'archives' ? 'archive' :
                                                            type === 'audio' ? 'audio' :
                                                                type === 'hls' ? 'hls' : type
                                            onDownload([{ url: value, type: singular }])
                                        }}
                                    >
                                        ⬇️
                                    </button>
                                </>
                            )}
                        </div>
                    </div>
                )
            })}
        </div>
    )
}
