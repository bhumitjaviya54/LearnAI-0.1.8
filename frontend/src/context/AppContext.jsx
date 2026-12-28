import { createContext, useContext, useState, useEffect } from 'react'
import { api, notify } from '../services/api'
import { Loading, Button, Empty } from '../components/UI'
const Context = createContext(null)
export const useApp = () => useContext(Context)
export function Provider({ children }) {
  const [user, setUser] = useState(),
    [slow, setSlow] = useState(false),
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
    const hint = setTimeout(() => setSlow(true), 3500)
    let retry
    async function connect(attempt = 0) {
      try {
        const profile = await api.get('/auth/profile', { timeout: 22000, signal: ctrl.signal })
        if (!profile?._id) throw new Error('Unexpected API response')
        if (!ctrl.signal.aborted) setUser(profile)
      } catch (err) {
        if (ctrl.signal.aborted || err.status === 401) return
        if (attempt < 3 && (!err.status || [500, 502, 503, 504].includes(err.status))) {
          setSlow(true)
          retry = setTimeout(() => connect(attempt + 1), 2000 * (2 ** attempt))
        } else setProblem(true)
      }
    }
    connect()
    return () => {
      ctrl.abort()
      clearTimeout(hint)
      clearTimeout(retry)
      window.removeEventListener('signed-out', clear)
    }
  }, [])
  async function logout() {
    try {
      await api.post('/auth/logout')
      setUser(null)
    } catch (e) {
      notify(e)
    }
  }
  if (user === undefined)
    return (
      <div className="max-w-lg mx-auto py-20">
        {problem ? (
          <Empty
            title="Couldn’t reach LearnAI"
            body="Check the API address and that the server is running."
          >
            <Button onClick={() => location.reload()}>Retry</Button>
          </Empty>
        ) : (
          <div role="status" className="text-center">
            <Loading />
            {slow && <p>Starting LearnAI. This can take a minute. We’ll retry automatically.</p>}
          </div>
        )}
      </div>
    )
  return (
    <Context.Provider value={{ user, setUser, logout, dark, toggle: () => setDark((v) => !v) }}>
      {children}
    </Context.Provider>
  )
}
