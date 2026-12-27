import { useEffect, useState } from 'react'
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom'
import {
  LayoutDashboard,
  Files,
  Layers,
  ClipboardList,
  Star,
  UserRound,
  LogOut,
  Menu,
  Moon,
  Sun,
  Search,
  X,
  ChevronDown,
} from 'lucide-react'
import { useApp } from '../context/AppContext'
import { Brand, Avatar, Icon } from '../components/UI'
import { StudyProvider } from '../components/StudyTools'
const links = [
  ['/', 'Dashboard', LayoutDashboard],
  ['/documents', 'My Documents', Files],
  ['/flashcards', 'Flashcards', Layers],
  ['/quizzes', 'Quizzes', ClipboardList],
  ['/favorites', 'Favorites', Star],
  ['/profile', 'Profile', UserRound],
]
export default function Shell() {
  const { user, dark, toggle, logout } = useApp()
  const [open, setOpen] = useState(false),
    [query, setQuery] = useState('')
  const route = useLocation(),
    go = useNavigate()
  const title =
    links.find(([path]) => path !== '/' && route.pathname.startsWith(path))?.[1] || 'Dashboard'
  useEffect(() => {
    setOpen(false)
    setQuery('')
    window.scrollTo(0, 0)
    document.title = title + ' | LearnAI'
  }, [route.key, title])
  useEffect(() => {
    function key(e) {
      if (e.key === 'Escape') setOpen(false)
      if ((e.ctrlKey || e.metaKey) && e.key === 'k') {
        e.preventDefault()
        document.getElementById('lookup')?.focus()
      }
    }
    window.addEventListener('keydown', key)
    return () => window.removeEventListener('keydown', key)
  }, [])
  return (
    <StudyProvider>
      {open && <button className="scrim" aria-label="Dismiss sidebar" onClick={() => setOpen(false)} />}
      <aside className={'sidebar ' + (open ? 'shown' : '')}>
        <div className="row">
          <Link to="/">
            <Brand />
          </Link>
          <Icon icon={X} label="Close navigation" className="mobile" onClick={() => setOpen(false)} />
        </div>
        <nav>
          {links.map(([to, label, I], i) => (
            <div key={to}>
              {i === 0 && <small>Workspace</small>}
              {i === 5 && <small>Account</small>}
              <NavLink to={to} end={i === 0}>
                <I size={19} />
                {label}
              </NavLink>
            </div>
          ))}
        </nav>
        <button className="logout" onClick={logout}>
          <LogOut size={18} />
          Log out
        </button>
      </aside>
      <div className="shell">
        <header className="topbar">
          <Icon label="Open navigation" icon={Menu} className="mobile" onClick={() => setOpen(true)} />
          <span className="mobile">
            <Brand />
          </span>
          <form
            onSubmit={(e) => {
              e.preventDefault()
              go('/documents?q=' + encodeURIComponent(query.trim()))
            }}
            className="search topsearch"
          >
            <Search size={17} />
            <input
              id="lookup"
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search your documents…"
              aria-label="Search all documents"
            />
            <kbd>Ctrl K</kbd>
          </form>
          <div className="flex items-center gap-4 ml-auto">
            <Icon icon={dark ? Sun : Moon} label={dark ? 'Light mode' : 'Dark mode'} onClick={toggle} />
            <Link className="profilelink" to="/profile" aria-label="My profile">
              <Avatar user={user} />
              <span>{user.name.split(' ')[0]}</span>
              <ChevronDown size={15} />
            </Link>
          </div>
        </header>
        <main className="content">
          <Outlet />
        </main>
      </div>
    </StudyProvider>
  )
}
