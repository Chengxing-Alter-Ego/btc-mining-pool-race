import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import App from './App.tsx'
import { liveSearch, loadSource } from './lib/mode.ts'
import './styles.css'
import './motion.css'

const search = import.meta.env.DEV ? window.location.search : liveSearch(window.location.search)
if (search !== window.location.search) window.history.replaceState(null, '', search)
const source = await loadSource(search)

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App source={source} />
  </StrictMode>,
)
