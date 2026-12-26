import React from 'react'
import ReactDOM from 'react-dom/client'
import { AboutPage, GCSS, ErrorBoundary } from '../ai-skill-atlas-explorer.jsx'

// Standalone /about/ page. It uses the AboutPage component and the global CSS of the main app.
ReactDOM.createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <style>{GCSS}</style>
    <ErrorBoundary>
      <AboutPage />
    </ErrorBoundary>
  </React.StrictMode>
)
