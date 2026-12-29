import { useState, useEffect } from 'react'
import { Link } from 'react-router-dom'
import { ArrowRight, Sun, Moon } from 'lucide-react'
import { Brand, Button, Password, Icon } from '../components/UI'
import EmailCode from '../components/EmailCode'
import { useApp } from '../context/AppContext'
import { api } from '../services/api'
import GoogleSignIn, { consumeGoogleChallenge } from '../components/GoogleSignIn'
import tutor from '../assets/tutor.svg'
export default function Auth({ mode = 'login' }) {
  const { setUser, dark, toggle, connecting, problem, retryConnection } = useApp()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [link, setLink] = useState(null)
  const [mailbox, setMailbox] = useState('')
  const [signup, setSignup] = useState(null)
  const [done, setDone] = useState(false)
  const register = mode === 'register'
  const forgot = mode === 'forgot'
  const reset = mode === 'reset'
  const login = mode === 'login'
  const [token] = useState(() => reset ? window.location.hash.slice(1) : '')
  useEffect(() => {
    if (reset) window.history.replaceState(window.history.state, '', window.location.pathname)
  }, [reset])
  const invalid = reset && !/^[a-f0-9]{64}$/.test(token)
  const [title, description, action] = link
    ? ['Connect Google', 'Enter your LearnAI password once to link ' + link.email + ' to your existing account.', 'Connect and sign in']
    : signup
    ? ['Finish registration', 'Confirm your name and choose a new LearnAI password. You can use Google or this password on your next visit.', 'Create account']
    : done && forgot
    ? ['Check your inbox', 'For registered addresses, look for a reset link in your inbox or spam folder. Use the newest link within 15 minutes. If nothing arrives, wait a minute before trying again.']
    : done && reset
    ? ['Password saved', 'You can now sign in with your email and new password.']
    : invalid
    ? ['Link unavailable', 'Open the full link from your email or request another one.']
    : forgot
    ? ['Forgot password?', 'Enter your LearnAI email to get a one-time password reset link.', 'Send reset link']
    : reset
    ? ['Choose a password', 'Use at least 8 characters. Saving signs you out on all devices.', 'Save password']
    : register
    ? ['Create your account', 'Set up your personal study space.', 'Create account']
    : ['Welcome back', 'Sign in to your LearnAI workspace.', 'Sign in']

  async function google(credential, password) {
    if (connecting || busy) return
    setBusy(true)
    setError('')
    try {
      if (register) {
        const identity = await api.post('/auth/google/preview', { credential })
        setSignup({ credential, name: identity.name, email: identity.email })
        return
      }
      const result = await api.post('/auth/google', { credential, password })
      if (result.confirmLink) setLink({ credential, email: result.email })
      else { consumeGoogleChallenge(); setUser(result) }
    } catch (e) {
      setError(e.message)
    } finally {
      setBusy(false)
    }
  }
  async function submit(event) {
    event.preventDefault()
    if (connecting || busy || done || invalid) return
    const form = Object.fromEntries(new FormData(event.currentTarget))
    if (link) return google(link.credential, form.password)
    if ((register || reset) && (reset ? form.newPassword : form.password) !== form.confirmPassword)
      return setError('Passwords do not match.')
    setBusy(true)
    setError('')
    try {
      if (forgot || reset) {
        if (forgot) await api.post('/auth/forgot-password', form)
        else {
          await api.post('/auth/reset-password', { ...form, token })
          setUser(null)
        }
        setDone(true)
      } else if (register) {
        const account = await api.post('/auth/register', signup ? { ...form, credential: signup.credential } : form)
        if (signup) consumeGoogleChallenge()
        setUser(account)
      } else {
        setUser(await api.post('/auth/login', form))
      }
    } catch (e) {
      setError(e.message)
    } finally {
      setBusy(false)
    }
  }
  return (
    <main className="auth">
      <div className="auth-art">
        <Brand />
        <div className="text-center">
          <img
            src={tutor}
            alt=""
            className="w-full max-w-md mx-auto motion-safe:animate-[show_300ms_ease-out]"
          />
          <h1>
            Turn your PDFs into
            <br />
            <span>study sessions.</span>
          </h1>
          <p>
            Ask questions, review flashcards and test
            <br />
            what you’ve learned, all in one place.
          </p>
        </div>
      </div>
      <div className="auth-form">
        <Icon
          label="Change theme"
          icon={dark ? Sun : Moon}
          onClick={toggle}
          className="absolute! right-5 top-5"
        />
        <form className="stack" key={signup ? 'google-registration' : mode} onSubmit={submit}>
          <div className="md:hidden mb-4">
            <Brand />
          </div>
          <div className="mb-2" aria-live="polite">
            <h1>{title}</h1>
            <p>{description}</p>
          </div>
          {!done && !invalid && <>
            {link ? (
              <Password key="link-password" label="LearnAI password" autoComplete="current-password" />
            ) : reset ? <>
              <Password name="newPassword" label="New password" />
              <Password name="confirmPassword" label="Confirm new password" />
            </> : <>
              {register && (
                <label>
                  Full name
                  <input
                    autoComplete="name"
                    name="name"
                    defaultValue={signup?.name || ''}
                    placeholder="Your full name"
                    minLength={2}
                    maxLength={80}
                    required
                  />
                </label>
              )}
              <label>
                Email address
                <input
                  name="email"
                  type="email"
                  onChange={event => setMailbox(event.target.value.trim().toLowerCase())}
                  autoComplete="email"
                  defaultValue={signup?.email || ''}
                  readOnly={Boolean(signup)}
                  maxLength={254}
                  placeholder="you@example.com"
                  required
                />
              </label>
              {register && !signup && <EmailCode key={mailbox} busy={busy || connecting} />}
              {!forgot && (
                <Password
                  label={signup ? 'Choose a LearnAI password' : 'Password'}
                  autoComplete={register ? 'new-password' : 'current-password'}
                />
              )}
              {register && <Password name="confirmPassword" label="Confirm password" />}
            </>}
            {(login || link) && <Link className="link text-sm self-end -mt-2" to="/forgot-password">
              Forgot password?
            </Link>}
            {error && <p className="error" role="alert">{error}</p>}
            {connecting && (problem ? (
              <p className="error text-center" role="alert">
                Couldn’t connect to LearnAI.{' '}
                <button type="button" className="link" onClick={retryConnection}>Retry</button>
              </p>
            ) : (
              <p className="fine text-center" role="status">
                Connecting to LearnAI. You can fill in the form while we retry automatically.
              </p>
            ))}
            <Button busy={busy} disabled={connecting} className="mt-1">
              {action}<ArrowRight size={17} />
            </Button>
          </>}
          {signup || link ? <button type="button" className="link text-sm" disabled={busy}
            onClick={() => { setError(''); setLink(null); setSignup(null) }}>
              {signup ? 'Use another account' : 'Cancel'}
            </button>
          : (login || register) ? <>
            {connecting ? <>
              <div className="auth-divider">OR</div>
              <button type="button" className="btn secondary w-full" disabled>Continue with Google</button>
            </> : <GoogleSignIn dark={dark} busy={busy} onCredential={google} />}
            <p className="text-center text-sm">
              {register ? 'Already have an account?' : 'New to LearnAI?'}{' '}
              <Link className="link" to={register ? '/login' : '/register'}>
                {register ? 'Sign in' : 'Create an account'}
              </Link>
            </p>
          </> : <>
            {reset && !done && (error || invalid) &&
              <Link className="link text-sm text-center" to="/forgot-password">Request another link</Link>}
            {forgot && done && <button type="button" className="link text-sm" onClick={() => setDone(false)}>
              Request another link
            </button>}
            <Link className="link text-sm text-center" to="/login">Back to sign in</Link>
          </>}
          <span className="fine text-center" data-testid="build-version">LearnAI v{__LEARN_AI_VERSION__}</span>
        </form>
      </div>
    </main>
  )
}
