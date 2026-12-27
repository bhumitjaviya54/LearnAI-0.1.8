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
    async function initialize() {
      const { clientId, nonce } = await api.get('/auth/google/config', { timeout: 10000 })
      if (!active) return
      if (!clientId) throw Error('Google sign-in is unavailable. The server needs GOOGLE_CLIENT_ID.')
      const google = await loadClient()
      if (!active) return
      if (!google) throw Error('Unable to load Google sign-in.')
      google.initialize({
        client_id: clientId, nonce, auto_select: false,
        callback: (response) => { if (active) callback.current(response.credential) },
      })
      google.renderButton(el, {
        type: 'standard', text: 'continue_with', shape: 'rectangular', size: 'large',
        theme: dark ? 'filled_black' : 'outline', width: Math.min(el.clientWidth, 400),
        locale: 'en',
      })
    }
    initialize().catch((e) => { if (active) setError(e.message) })
    return () => { active = false; el.replaceChildren() }
  }, [retry, dark])
  return (
    <>
      <div className="auth-divider">OR</div>
      <div className="min-w-0" inert={busy}>
        <div ref={host} className="google-slot" hidden={!!error} />
        {error && <>
          <button type="button" className="btn secondary w-full" disabled>Continue with Google</button>
          <p className="fine text-center mt-2">{error}{' '}
            <button className="link" type="button" onClick={() => { setError(''); setRetry((v) => v + 1) }}>
              Retry
            </button>
          </p>
        </>}
      </div>
    </>
  )
}
