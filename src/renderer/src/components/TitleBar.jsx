import { useState, useEffect } from 'react'
import { Minus, Square, X, Maximize2 } from 'lucide-react'

export default function TitleBar() {
    const [isMaximized, setIsMaximized] = useState(false)

    useEffect(() => {
        if (!window.api?.windowIsMaximized) return
        const checkMaximized = async () => {
            try {
                const maximized = await window.api.windowIsMaximized()
                setIsMaximized(!!maximized)
            } catch {
                // not in Electron, ignore
            }
        }

        checkMaximized()

        const interval = setInterval(checkMaximized, 1000)
        return () => clearInterval(interval)
    }, [])

    const handleMinimize = () => window.api?.windowMinimize?.()
    const handleMaximize = () => isMaximized ? window.api?.windowUnmaximize?.() : window.api?.windowMaximize?.()
    const handleClose = () => window.api?.windowClose?.()

    return (
        <div className="titlebar">
            <div className="titlebar-drag-region">
                <div className="titlebar-title">Universal Scraper</div>
            </div>
            <div className="titlebar-controls">
                <button className="titlebar-button titlebar-button-minimize" onClick={handleMinimize} title="Minimize">
                    <Minus size={14} />
                </button>
                <button className="titlebar-button titlebar-button-maximize" onClick={handleMaximize} title={isMaximized ? 'Restore' : 'Maximize'}>
                    {isMaximized ? <Square size={12} /> : <Maximize2 size={14} />}
                </button>
                <button className="titlebar-button titlebar-button-close" onClick={handleClose} title="Close">
                    <X size={14} />
                </button>
            </div>
        </div>
    )
}
