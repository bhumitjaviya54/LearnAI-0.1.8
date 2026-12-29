import { useEffect, useState } from 'react'
import { Navigate, Outlet, useLocation } from 'react-router-dom'
import { useApp } from '../context/AppContext'
export function Guard() {
  const { user, connecting } = useApp(),
    loc = useLocation()
  // Give an existing session a moment to resume without flashing a sign-in form.
  const [waiting, setWaiting] = useState(connecting)
  useEffect(() => {
    if (!connecting) return
    const timer = setTimeout(() => setWaiting(false), 300)
    return () => clearTimeout(timer)
  }, [connecting])
  if (connecting && waiting) return <span role="status" className="sr-only">Checking session…</span>
  return user ? <Outlet /> : <Navigate to="/login" state={{ from: loc.pathname + loc.search }} replace />
}
