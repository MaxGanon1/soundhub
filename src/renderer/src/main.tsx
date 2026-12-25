import React from 'react'
import ReactDOM from 'react-dom/client'
import App from './App'
import { MiniPlayer } from './components/MiniPlayer'
import { ThemeApplier } from './components/ThemeApplier'
import './index.css'

const isMini = new URLSearchParams(window.location.search).get('mini') === '1'

ReactDOM.createRoot(document.getElementById('root') as HTMLElement).render(
  <React.StrictMode>
    {isMini ? (
      <>
        <ThemeApplier />
        <MiniPlayer />
      </>
    ) : (
      <App />
    )}
  </React.StrictMode>
)
