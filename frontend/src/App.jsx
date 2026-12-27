import { lazy, Suspense } from 'react'
import { Routes, Route, Navigate, useLocation } from 'react-router-dom'
import { useApp } from './context/AppContext'
import { Guard } from './routes/Guard'
import { Loading } from './components/UI'
import Shell from './layouts/Shell'
import Auth from './pages/Auth'
const Documents = lazy(() => import('./pages/Documents'))
const Flashcards = lazy(() => import('./pages/Flashcards'))
const Quizzes = lazy(() => import('./pages/Quizzes'))
const TakeQuiz = lazy(() => import('./pages/Quizzes').then((m) => ({ default: m.TakeQuiz })))
const Result = lazy(() => import('./pages/Quizzes').then((m) => ({ default: m.Result })))
const Profile = lazy(() => import('./pages/Profile'))
const Dashboard = lazy(() => import('./pages/Dashboard'))
const Workspace = lazy(() => import('./pages/Workspace'))
export default function App() {
  const { user } = useApp(),
    loc = useLocation()
  const redirect = <Navigate replace to={loc.state?.from || '/'} />
  return (
    <Suspense fallback={<Loading />}>
      <Routes>
        <Route path="/login" element={user ? redirect : <Auth key="login" />} />
        <Route path="/register" element={user ? redirect : <Auth key="register" mode="register" />} />
        <Route path="/forgot-password" element={<Auth key="forgot" mode="forgot" />} />
        <Route path="/reset-password" element={<Auth key="reset" mode="reset" />} />
        <Route element={<Guard />}>
          <Route element={<Shell />}>
            <Route index element={<Dashboard />} />
            <Route path="documents" element={<Documents key={loc.key} />} />
            <Route path="documents/:id" element={<Workspace key={loc.pathname} />} />
            <Route path="flashcards" element={<Flashcards key={loc.key} />} />
            <Route path="favorites" element={<Flashcards key="favorites" favorites />} />
            <Route path="quizzes" element={<Quizzes />} />
            <Route path="quizzes/:id" element={<TakeQuiz key={loc.key} />} />
            <Route path="quizzes/:id/results/:attempt" element={<Result key={loc.key} />} />
            <Route path="profile" element={<Profile />} />
            <Route path="*" element={<Navigate to="/" replace />} />
          </Route>
        </Route>
      </Routes>
    </Suspense>
  )
}
