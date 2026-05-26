export default function SettingsPanel({
    options = {},
    setOptions,
    density,
    setDensity,
    theme,
    setTheme,
    onReset
}) {
    return (
        <div className="settings-panel">
            <div className="settings-header">
                <h2 className="settings-title">Settings</h2>
            </div>

            <div className="settings-content">
                <section className="settings-section">
                    <h3 className="settings-section-title">Appearance</h3>
                    <div className="settings-group">
                        <label className="settings-label">
                            <span className="settings-label-text">Theme</span>
                            <select
                                className="select"
                                value={theme}
                                onChange={e => setTheme(e.target.value)}
                            >
                                <option value="system">System</option>
                                <option value="light">Light</option>
                                <option value="dark">Dark</option>
                            </select>
                        </label>

                        <label className="settings-label">
                            <span className="settings-label-text">Density</span>
                            <select
                                className="select"
                                value={density}
                                onChange={e => setDensity(e.target.value)}
                            >
                                <option value="comfy">Comfy</option>
                                <option value="cozy">Cozy</option>
                                <option value="compact">Compact</option>
                            </select>
                        </label>
                    </div>
                </section>

                <section className="settings-section">
                    <h3 className="settings-section-title">Scraping Options</h3>
                    <div className="settings-group">
                        <label className="settings-checkbox">
                            <input
                                type="checkbox"
                                checked={options.pagination}
                                onChange={e => setOptions(o => ({ ...o, pagination: e.target.checked }))}
                            />
                            <span>Enable pagination</span>
                        </label>

                        <label className="settings-checkbox">
                            <input
                                type="checkbox"
                                checked={options.infiniteScroll}
                                onChange={e => setOptions(o => ({ ...o, infiniteScroll: e.target.checked }))}
                            />
                            <span>Enable infinite scroll</span>
                        </label>

                        <label className="settings-label">
                            <span className="settings-label-text">Scroll timeout (ms)</span>
                            <input
                                className="input"
                                type="number"
                                value={options.scrollTimeoutMs}
                                onChange={e => setOptions(o => ({ ...o, scrollTimeoutMs: Number(e.target.value) || 0 }))}
                            />
                        </label>

                        <label className="settings-label">
                            <span className="settings-label-text">Max scrolls</span>
                            <input
                                className="input"
                                type="number"
                                value={options.maxScrolls}
                                onChange={e => setOptions(o => ({ ...o, maxScrolls: Number(e.target.value) || 0 }))}
                            />
                        </label>

                        <label className="settings-label">
                            <span className="settings-label-text">Wait after load (ms)</span>
                            <input
                                className="input"
                                type="number"
                                value={options.waitAfterLoadMs}
                                onChange={e => setOptions(o => ({ ...o, waitAfterLoadMs: Number(e.target.value) || 0 }))}
                            />
                        </label>

                        <label className="settings-label">
                            <span className="settings-label-text">Max pages</span>
                            <input
                                className="input"
                                type="number"
                                value={options.maxPages}
                                onChange={e => setOptions(o => ({ ...o, maxPages: Number(e.target.value) || 1 }))}
                            />
                        </label>

                        <label className="settings-label">
                            <span className="settings-label-text">Next page selector</span>
                            <input
                                className="input"
                                value={options.nextSelector}
                                onChange={e => setOptions(o => ({ ...o, nextSelector: e.target.value }))}
                                placeholder="e.g., a[rel=next]"
                            />
                        </label>

                        <label className="settings-label">
                            <span className="settings-label-text">User agent</span>
                            <input
                                className="input"
                                value={options.userAgent}
                                onChange={e => setOptions(o => ({ ...o, userAgent: e.target.value }))}
                                placeholder="Leave empty for default"
                            />
                        </label>
                    </div>
                </section>

                <section className="settings-section">
                    <h3 className="settings-section-title">CSS Selectors</h3>
                    <div className="settings-group">
                        <label className="settings-label">
                            <span className="settings-label-text">Text selector</span>
                            <input
                                className="input"
                                value={options.selectors?.text || ''}
                                onChange={e => setOptions(o => ({
                                    ...o,
                                    selectors: { ...o.selectors, text: e.target.value }
                                }))}
                            />
                        </label>

                        <label className="settings-label">
                            <span className="settings-label-text">Images selector</span>
                            <input
                                className="input"
                                value={options.selectors?.images || ''}
                                onChange={e => setOptions(o => ({
                                    ...o,
                                    selectors: { ...o.selectors, images: e.target.value }
                                }))}
                            />
                        </label>

                        <label className="settings-label">
                            <span className="settings-label-text">Videos selector</span>
                            <input
                                className="input"
                                value={options.selectors?.videos || ''}
                                onChange={e => setOptions(o => ({
                                    ...o,
                                    selectors: { ...o.selectors, videos: e.target.value }
                                }))}
                            />
                        </label>

                        <label className="settings-label">
                            <span className="settings-label-text">Audio selector</span>
                            <input
                                className="input"
                                value={options.selectors?.audio || ''}
                                onChange={e => setOptions(o => ({
                                    ...o,
                                    selectors: { ...o.selectors, audio: e.target.value }
                                }))}
                            />
                        </label>
                    </div>
                </section>

                <section className="settings-section">
                    <h3 className="settings-section-title">Cookies</h3>
                    <div className="settings-group">
                        <button
                            className="btn btn-secondary"
                            onClick={async () => {
                                const cookies = await window.api.importCookies()
                                if (Array.isArray(cookies)) setOptions(o => ({ ...o, cookies }))
                            }}
                        >
                            Import Cookies
                        </button>
                        <div className="settings-info">
                            {options.cookies?.length || 0} cookies loaded
                        </div>
                    </div>
                </section>

                <section className="settings-section">
                    <h3 className="settings-section-title">Presets</h3>
                    <div className="settings-group">
                        <div className="preset-buttons">
                            {['instagram', 'reddit', 'twitter', 'facebook'].map(p => (
                                <button
                                    key={p}
                                    className="btn btn-secondary"
                                    onClick={() => {
                                        const presets = {
                                            instagram: {
                                                selectors: {
                                                    images: 'img[src], source[srcset]',
                                                    videos: 'video[src], video source[src]'
                                                }
                                            },
                                            reddit: {
                                                selectors: {
                                                    images: 'img[src]',
                                                    videos: 'video source[src], video[src]'
                                                }
                                            },
                                            twitter: {
                                                selectors: {
                                                    images: 'img[src]',
                                                    videos: 'video[src], video source[src]'
                                                }
                                            },
                                            facebook: {
                                                selectors: {
                                                    images: 'img[src]',
                                                    videos: 'video[src], video source[src]'
                                                }
                                            }
                                        }
                                        setOptions(o => ({
                                            ...o,
                                            selectors: { ...o.selectors, ...(presets[p].selectors || {}) }
                                        }))
                                    }}
                                >
                                    {p.charAt(0).toUpperCase() + p.slice(1)}
                                </button>
                            ))}
                        </div>
                    </div>
                </section>

                <section className="settings-section">
                    <button className="btn btn-danger" onClick={onReset}>
                        Reset to Defaults
                    </button>
                </section>
            </div>
        </div>
    )
}
