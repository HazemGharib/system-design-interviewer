import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { registerSW } from 'virtual:pwa-register'
import './index.css'
import App from './App.tsx'

function swRefreshMessage(): string {
  try {
    const raw = localStorage.getItem('sysdesign-interview-v5')
    const lang = raw ? (JSON.parse(raw) as { lang?: string }).lang : undefined
    if (lang === 'en') return 'New content available. Refresh the page?'
    if (lang === 'ar') return 'محتوى جديد متاح. هل تريد تحديث الصفحة؟'
  } catch {
    /* ignore */
  }
  return 'محتوى جديد متاح / New content available. تحديث؟ / Refresh?'
}

registerSW({
  onNeedRefresh() {
    if (confirm(swRefreshMessage())) {
      window.location.reload()
    }
  },
  onOfflineReady() {
    console.log('App ready to work offline')
  },
})

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
