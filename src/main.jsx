import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.jsx'
import logoUrl from './assets/logo.png'

const iconLink =
  document.querySelector('link[rel="icon"]') || document.createElement('link')
iconLink.rel = 'icon'
iconLink.type = 'image/png'
iconLink.href = logoUrl
document.head.appendChild(iconLink)

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <App />
  </StrictMode>,
)