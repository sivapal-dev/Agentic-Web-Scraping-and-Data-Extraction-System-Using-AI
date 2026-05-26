import './assets/main.css'
import './assets/professional.css'

import { createRoot } from 'react-dom/client'
import { useState } from 'react'
import App from './App'
import AppModern from './AppModern'

function AppWrapper() {
  const [useModern, setUseModern] = useState(true)

  return (
    <>
      <button
        onClick={() => setUseModern(!useModern)}
        style={{
          position: 'fixed',
          bottom: '1rem',
          right: '1rem',
          zIndex: 9999,
          padding: '0.5rem 1rem',
          borderRadius: '8px',
          background: 'var(--accent)',
          color: 'white',
          border: 'none',
          cursor: 'pointer',
          fontSize: '0.875rem',
          fontWeight: 600,
          boxShadow: '0 4px 12px rgba(0, 0, 0, 0.3)'
        }}
        title="Toggle UI version"
      >
        {useModern ? '🔄 Classic UI' : '🔄 Modern UI'}
      </button>
      {useModern ? <AppModern /> : <App />}
    </>
  )
}

createRoot(document.getElementById('root')).render(
  <AppWrapper />
)
