import { createContext, useContext, useState, useEffect } from 'react'
import { api, notify } from '../services/api'
const Context = createContext(null)
export const useApp = () => useContext(Context)
export function Provider({ children }) {
  const [user, setUser] = useState(),
    [connection, setConnection] = useState(0),
    [problem, setProblem] = useState(false),
    [dark, setDark] = useState(() => localStorage.getItem('theme') === 'dark')
  useEffect(() => {
    document.documentElement.classList.toggle('dark', dark)
    localStorage.setItem('theme', dark ? 'dark' : 'light')
  }, [dark])
  useEffect(() => {
    const clear = () => setUser(null)
    window.addEventListener('signed-out', clear)
    const ctrl = new AbortController()
    // A sleeping host can return several fast gateway errors before the API starts.
    const deadline = Date.now() + 90000
    let retry
    async function connect(attempt = 0) {
      try {
        const remaining = deadline - Date.now()
        if (remaining <= 0) return setProblem(true)
        const profile = await api.get('/auth/profile', {
          timeout: Math.min(22000, remaining), signal: ctrl.signal,
        })
        if (!profile?._id) throw new Error('Unexpected API response')
        if (!ctrl.signal.aborted) setUser(profile)
      } catch (err) {
        if (ctrl.signal.aborted || err.status === 401) return
        const delay = Math.min(2000 * (2 ** attempt), 8000)
        if (Date.now() + delay < deadline && (!err.status || [500, 502, 503, 504].includes(err.status))) {
          retry = setTimeout(() => connect(attempt + 1), delay)
        } else setProblem(true)
      }
    }
    connect()
    return () => {
      ctrl.abort()
      clearTimeout(retry)
      window.removeEventListener('signed-out', clear)
    }
  }, [connection])
  function retryConnection() {
    setProblem(false)
    setConnection(n => n + 1)
  }
  async function logout() {
    try {
      await api.post('/auth/logout')
      setUser(null)
    } catch (e) {
      notify(e)
    }
  }
  return (
    <Context.Provider value={{
      user, setUser, logout, dark, toggle: () => setDark((v) => !v),
      connecting: user === undefined, problem, retryConnection,
    }}>
      {children}
    </Context.Provider>
  )
}
