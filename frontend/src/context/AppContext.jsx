import { createContext, useContext, useState, useEffect } from 'react'
import { api, notify } from '../services/api'
import { Loading, Button, Empty } from '../components/UI'
const Context = createContext(null)
export const useApp = () => useContext(Context)
export function Provider({ children }) {
  const [user, setUser] = useState(),
    [problem, setProblem] = useState(false),
    [dark, setDark] = useState(() => localStorage.getItem('theme') === 'dark')
  useEffect(() => {
    document.documentElement.classList.toggle('dark', dark)
    localStorage.setItem('theme', dark ? 'dark' : 'light')
  }, [dark])
  useEffect(() => {
    const clear = () => setUser(null)
    window.addEventListener('signed-out', clear)
    api
      .get('/auth/profile')
      .then(setUser)
      .catch(() => setProblem(true))
    return () => window.removeEventListener('signed-out', clear)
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
          <Loading />
        )}
      </div>
    )
  return (
    <Context.Provider value={{ user, setUser, logout, dark, toggle: () => setDark((v) => !v) }}>
      {children}
    </Context.Provider>
  )
}
