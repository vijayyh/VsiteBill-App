import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.tsx'
import { CrashGuard } from './components/CrashGuard'
import { startSplash, wakeOnResume } from './lib/splash'
import './lib/theme'

// Before React renders: start waking the server (the splash then plays once the app has rendered).
startSplash()
wakeOnResume()

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    {/* The last net, for a crash outside any one screen (each screen also has its own). */}
    <div className="min-h-screen flex flex-col bg-page">
      <CrashGuard>
        <App />
      </CrashGuard>
    </div>
  </StrictMode>,
)
