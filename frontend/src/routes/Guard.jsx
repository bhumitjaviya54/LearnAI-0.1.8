import { Navigate, Outlet, useLocation } from 'react-router-dom'
import { useApp } from '../context/AppContext'
export function Guard() {
  const { user } = useApp(),
    loc = useLocation()
  return user ? <Outlet /> : <Navigate to="/login" state={{ from: loc.pathname + loc.search }} replace />
}
