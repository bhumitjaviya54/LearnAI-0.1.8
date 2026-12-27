import { createRoot } from 'react-dom/client'
import { BrowserRouter } from 'react-router-dom'
import { Toaster } from 'react-hot-toast'
import '@fontsource-variable/inter'
import './styles.css'
import { Provider } from './context/AppContext'
import App from './App'
createRoot(document.getElementById('root')).render(
  <BrowserRouter>
    <Provider>
      <App />
    </Provider>
    <Toaster
      position="bottom-center"
      toastOptions={{ style: { fontSize: 14, background: 'var(--surface)', color: 'var(--ink)' } }}
    />
  </BrowserRouter>,
)
