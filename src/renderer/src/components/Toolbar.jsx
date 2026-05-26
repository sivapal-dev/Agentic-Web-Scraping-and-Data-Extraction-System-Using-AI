export default function Toolbar({
    address,
    setAddress,
    engine,
    setEngine,
    onNavigate,
    onScrape,
    onStop,
    loading,
    engines = [],
    findText,
    setFindText,
    onFind,
    onFindNext,
    onFindPrev,
    onClearFind,
    findStats = { matches: 0, active: false },
    options = {},
    setOptions = () => { }
}) {
    return (
        <div className="toolbar-modern">
            <div className="toolbar-section toolbar-section-main">
                <div className="input-group">
                    <input
                        id="url-input"
                        className="input input-url"
                        value={address}
                        onChange={(e) => setAddress(e.target.value)}
                        onKeyDown={(e) => { if (e.key === 'Enter') onNavigate() }}
                        placeholder="Enter URL to scrape..."
                    />
                    <button className="btn btn-primary" onClick={onNavigate}>
                        <span>Open</span>
                    </button>
                </div>

                <select
                    className="select select-engine"
                    value={engine}
                    onChange={(e) => setEngine(e.target.value)}
                >
                    {engines.map((e) => (
                        <option key={e.id} value={e.id}>{e.label}</option>
                    ))}
                </select>

                <div className="input-group-compact">
                    <label className="input-label" title="Maximum pages to scrape for pagination">Pages:</label>
                    <input
                        type="number"
                        className="input input-compact"
                        value={options.maxPages || 1}
                        onChange={(e) => setOptions({ ...options, maxPages: parseInt(e.target.value) || 1 })}
                        min="1"
                        max="100"
                        style={{ width: '60px' }}
                    />
                </div>

                <div className="input-group-compact">
                    <label className="input-label" title="Wait time (ms) after page load for lazy content">Wait:</label>
                    <input
                        type="number"
                        className="input input-compact"
                        value={options.waitAfterLoadMs || 0}
                        onChange={(e) => setOptions({ ...options, waitAfterLoadMs: parseInt(e.target.value) || 0 })}
                        min="0"
                        max="10000"
                        step="500"
                        style={{ width: '70px' }}
                    />
                    <span className="text-xs" style={{ color: 'var(--muted)' }}>ms</span>
                </div>

                <div className="toolbar-actions">
                    <button
                        className="btn btn-accent"
                        onClick={onScrape}
                        disabled={loading}
                    >
                        {loading ? '⏳ Scraping...' : '🔍 Scrape'}
                    </button>
                    <button
                        className="btn btn-ghost"
                        onClick={onStop}
                        disabled={!loading}
                    >
                        Stop
                    </button>
                </div>
            </div>

            <div className="toolbar-section toolbar-section-search">
                <div className="search-group">
                    <input
                        id="find-input"
                        className="input input-search"
                        placeholder="Find in page..."
                        value={findText}
                        onChange={(e) => setFindText(e.target.value)}
                        onKeyDown={(e) => {
                            if (e.key === 'Enter') {
                                e.shiftKey ? onFindPrev() : onFindNext()
                                e.preventDefault()
                            } else if (e.key === 'Escape') {
                                onClearFind()
                                setFindText('')
                            }
                        }}
                    />
                    <div className="search-controls">
                        <button className="btn-icon" onClick={onFind} title="Find">
                            🔍
                        </button>
                        <button className="btn-icon" onClick={onFindPrev} title="Previous">
                            ↑
                        </button>
                        <button className="btn-icon" onClick={onFindNext} title="Next">
                            ↓
                        </button>
                        {findStats.active && (
                            <span className="search-stats">
                                {findStats.matches} matches
                            </span>
                        )}
                        <button
                            className="btn-icon"
                            onClick={() => { onClearFind(); setFindText('') }}
                            title="Clear"
                        >
                            ×
                        </button>
                    </div>
                </div>
            </div>
        </div>
    )
}
