import { useEffect, useRef, useState } from 'react'
import { api } from '../services/api'

let client
function loadClient() {
  if (window.google?.accounts?.id) return Promise.resolve(window.google.accounts.id)
  if (!client) client = new Promise((resolve, reject) => {
    const script = document.createElement('script')
    const timeout = setTimeout(() => {
      client = undefined
      script.remove()
      reject(Error('Google sign-in took too long to load. Check your browser settings.'))
    }, 12000)
    script.src = 'https://accounts.google.com/gsi/client'
    script.async = true
    script.onload = () => {
      clearTimeout(timeout)
      resolve(window.google?.accounts?.id)
    }
    script.onerror = () => {
      clearTimeout(timeout)
      client = undefined
      script.remove()
      reject(Error('Google could not load. Check your connection or browser settings.'))
    }
    document.head.appendChild(script)
  })
  return client
}

// One GIS client per document. Render new buttons without replacing the nonce or callback.
let setup, current, consumed = false
export function consumeGoogleChallenge() { consumed = true }
function getGoogle() {
  if (!setup) setup = (async () => {
    const { clientId, nonce } = await api.get('/auth/google/config', { timeout: 15000 })
    if (!clientId || !nonce) throw Error('Google sign-in is unavailable.')
    const google = await loadClient()
    if (!google) { client = undefined; throw Error('Unable to load Google sign-in.') }
    google.initialize({
      client_id: clientId, nonce, auto_select: false,
      callback: response => current?.(response.credential),
    })
    return { google, expires: Date.now() + 9 * 60000 }
  })().catch(error => { setup = undefined; throw error })
  return setup
}

export default function GoogleSignIn({ onCredential, busy, dark }) {
  const host = useRef(null)
  const callback = useRef(onCredential)
  callback.current = onCredential
  const [error, setError] = useState('')
  const [retry, setRetry] = useState(0)
  useEffect(() => {
    let active = true
    setError('')
    const el = host.current
    let timer
    if (consumed) {
      // Returning to authentication after signing out needs a fresh, server-bound nonce.
      window.location.reload()
      return
    }
    const handle = credential => callback.current(credential)
    current = handle
    async function initialize() {
      const { google, expires } = await getGoogle()
      if (!active) return
      const expired = () => {
        setError('Google sign-in expired. Refresh this page to try again.')
        if (current === handle) current = undefined
      }
      if (Date.now() >= expires) return expired()
      timer = setTimeout(expired, expires - Date.now())
      google.renderButton(el, {
        type: 'standard', text: 'continue_with', shape: 'rectangular', size: 'large',
        theme: dark ? 'filled_black' : 'outline', width: Math.min(el.clientWidth, 400),
        locale: 'en',
      })
    }
    initialize().catch((e) => { if (active) setError(e.message) })
    return () => { active = false; clearTimeout(timer); if (current === handle) current = undefined; el.replaceChildren() }
  }, [retry, dark])
  return (
    <>
      <div className="auth-divider">OR</div>
      <div className="min-w-0" inert={busy}>
        <div ref={host} className="google-slot" hidden={!!error} />
        {error && <>
          <button type="button" className="btn secondary w-full" disabled>Continue with Google</button>
          <p className="fine text-center mt-2">{error}{' '}
            <button className="link" type="button" onClick={() => { if (error.includes('expired')) return window.location.reload(); setError(''); setRetry((v) => v + 1) }}>
              Retry
            </button>
          </p>
        </>}
      </div>
    </>
  )
}
