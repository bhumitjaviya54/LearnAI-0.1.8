import { useState, useEffect } from 'react'
import { api } from '../services/api'
import { Button } from './UI'

export default function EmailCode({ change = false, busy }) {
  const [sending, setSending] = useState(false)
  const [error, setError] = useState('')
  const [sent, setSent] = useState(false)
  const [seconds, setSeconds] = useState(0)
  useEffect(() => {
    if (!seconds) return
    const timer = setTimeout(() => setSeconds(seconds - 1), 1000)
    return () => clearTimeout(timer)
  }, [seconds])
  async function send(event) {
    const field = event.currentTarget.form.elements.email
    if (!field.reportValidity()) return
    setSending(true)
    setError('')
    try {
      await api.post(change ? '/auth/change-email-code' : '/auth/registration-code',
        { email: field.value }, { timeout: 45000 })
      setSent(true)
      setSeconds(60)
    } catch (e) { setError(e.message) }
    finally { setSending(false) }
  }
  return <div className="stack" style={{gap: 8}}>
    <label>Email verification code
      <input name="emailCode" autoComplete="one-time-code" inputMode="numeric" pattern="[0-9]{8}"
        placeholder="8-digit code" maxLength={8} required />
    </label>
    <Button type="button" className="secondary" busy={sending}
      disabled={busy || seconds > 0} onClick={send}>
      {seconds ? 'Resend in ' + seconds + 's' : sent ? 'Resend code' : 'Send code'}
    </Button>
    {sent && <p role="status" className="fine">Check your inbox and spam folder. The newest code works for 10 minutes.</p>}
    {error && <p className="error" role="alert">{error}</p>}
  </div>
}
