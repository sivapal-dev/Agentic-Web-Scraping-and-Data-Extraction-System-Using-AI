import { useState } from 'react'
import { Search, Bot, BarChart3, Settings, History, ChevronLeft, ChevronRight } from 'lucide-react'

const MENU_ITEMS = [
    { id: 'scrape', label: 'Scrape', icon: Search },
    { id: 'ai', label: 'AI Agent', icon: Bot },
    { id: 'results', label: 'Results', icon: BarChart3 },
    { id: 'custom', label: 'Custom', icon: Settings },
    { id: 'history', label: 'History', icon: History },
    { id: 'settings', label: 'Settings', icon: Settings }
]

export default function Sidebar({ activeView, onViewChange, resultCounts = {} }) {
    const [collapsed, setCollapsed] = useState(false)

    return (
        <aside className={`sidebar ${collapsed ? 'sidebar-collapsed' : ''}`}>
            <div className="sidebar-header">
                <div className="sidebar-brand">
                    {!collapsed && <span className="sidebar-brand-text">Universal Scraper</span>}
                    <button
                        className="btn-icon sidebar-toggle"
                        onClick={() => setCollapsed(!collapsed)}
                        title={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
                    >
                        {collapsed ? <ChevronRight size={16} /> : <ChevronLeft size={16} />}
                    </button>
                </div>
            </div>

            <nav className="sidebar-nav">
                {MENU_ITEMS.map(item => {
                    const count = resultCounts[item.id] || 0
                    const isActive = activeView === item.id

                    return (
                        <button
                            key={item.id}
                            className={`sidebar-item ${isActive ? 'sidebar-item-active' : ''}`}
                            onClick={() => onViewChange(item.id)}
                            title={collapsed ? item.label : ''}
                        >
                            <item.icon className="sidebar-item-icon" size={18} />
                            {!collapsed && (
                                <>
                                    <span className="sidebar-item-label">{item.label}</span>
                                    {count > 0 && (
                                        <span className="sidebar-item-badge">{count}</span>
                                    )}
                                </>
                            )}
                        </button>
                    )
                })}
            </nav>

            <div className="sidebar-footer">
                {!collapsed && (
                    <div className="sidebar-footer-info">
                        <div className="text-xs muted">v1.0.0</div>
                    </div>
                )}
            </div>
        </aside>
    )
}
