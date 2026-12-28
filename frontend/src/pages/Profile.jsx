import { useState } from 'react'
import toast from 'react-hot-toast'
import { LogOut, LockKeyhole, Save } from 'lucide-react'
import EmailCode from '../components/EmailCode'
import { useApp } from '../context/AppContext'
import { useLoad } from '../hooks/useLoad'
import { Button, Password, Avatar, Heading, Wait, Progress } from '../components/UI'
import { api, notify } from '../services/api'
import { date } from '../utils'
export default function Profile() {
  const { user, setUser, logout } = useApp()
  const [email, setEmail] = useState(user.email)
  const [sent, setSent] = useState(false)
  async function sendLink() {
    setBusy('email')
    try {
      await api.post('/auth/forgot-password', { email: user.email })
      setSent(true)
    } catch (error) {
      notify(error)
    } finally {
      setBusy('')
    }
  }
  const [busy, setBusy] = useState(''),
    state = useLoad('/dashboard/overview'),
    data = state.data
  async function save(e) {
    e.preventDefault()
    const form = e.currentTarget,
      info = new FormData(form),
      profile = form.id === 'profile'
    setBusy(form.id)
    try {
      if (profile) {
        if (info.get('profileImage').size > 3145728) throw new Error('Choose a photo up to 3 MB.')
        const updated = await api.put('/auth/profile', info)
        setUser(updated)
        setEmail(updated.email)
        form.elements.profileImage.value = ''
        toast.success('Profile updated')
      } else {
        const values = Object.fromEntries(info)
        if (values.newPassword !== values.confirmPassword) throw new Error('Passwords do not match.')
        await api.put('/auth/change-password', values)
        form.reset()
        toast.success('Password changed')
      }
    } catch (error) {
      notify(error)
    } finally {
      setBusy('')
    }
  }
  return (
    <div className="stack page">
      <Heading title="Profile" subtitle={'Member since ' + date(user.createdAt)}>
        <Button className="secondary" icon={LogOut} onClick={logout}>
          Log out
        </Button>
      </Heading>
      <div className="profilegrid">
        <form className="panel stack" id="profile" onSubmit={save}>
          <h2>Personal details</h2>
          <div className="flex items-center gap-4 portrait">
            <Avatar user={user} />
            <label className="min-w-0">
              {user.profileImage ? 'Replace profile picture' : 'Profile picture'}
              <input type="file" accept="image/jpeg,image/png,image/webp" name="profileImage" />
              <span className="fine">PNG, JPG or WebP · 3 MB maximum</span>
            </label>
          </div>
          <label>
            Full name
            <input name="name" defaultValue={user.name} minLength={2} maxLength={80} required />
          </label>
          <label>
            Email address
            <input name="email" type="email" value={email} readOnly={user.googleLinked} onChange={e => setEmail(e.target.value)} maxLength={254} required />
          </label>
          {user.googleLinked && <p className="fine">Connected to Google. Your uploaded picture takes priority.</p>}
          {email.trim().toLowerCase() !== user.email &&
            <>
              <EmailCode key={email.trim().toLowerCase()} busy={!!busy} change />
              <Password name="emailPassword" autoComplete="current-password" label="Confirm password to change email" />
            </>}
          <Button icon={Save} busy={busy === 'profile'} disabled={!!busy}>
            Save changes
          </Button>
        </form>
        {!user.hasPassword ? (
          <section className="panel stack">
            <h2>Set a LearnAI password</h2>
            <p>You signed up with Google. Set a password to also sign in with your email.</p>
            {sent ? <p role="status">Check your inbox for a link. It expires in 15 minutes.</p> :
              <Button type="button" className="secondary mt-auto" busy={busy === 'email'} disabled={!!busy}
                icon={LockKeyhole} onClick={sendLink}>Email me a link</Button>}
          </section>
        ) : <form className="panel stack" id="change"  onSubmit={save}>
          <h2>Change password</h2>
          <input hidden readOnly autoComplete="username" value={user.email} />
          <Password name="currentPassword" autoComplete="current-password" label="Current password" />
          <Password name="newPassword" label="New password" />
          <Password name="confirmPassword" label="Confirm new password" />
          <Button
            className="secondary mt-auto"
            icon={LockKeyhole}
            busy={busy === 'change'}
            disabled={!!busy}
          >
            Update password
          </Button>
        </form>}
      </div>
      <section className="panel stack">
        <h2>Learning statistics</h2>
        {!data ? (
          <Wait state={state} />
        ) : (
          <>
            <div className="resultstats">
              {[
                ['Documents', data.documents],
                ['Completed attempts', data.attempts],
                ['Average score', data.attempts ? data.average + '%' : '—'],
                ['Learned cards', data.learned + ' / ' + data.cards],
              ].map(([k, v]) => (
                <div key={k}>
                  <strong>{v}</strong>
                  <p>{k}</p>
                </div>
              ))}
            </div>
            <Progress value={(100 * data.learned) / (data.cards || 1)} />
          </>
        )}
      </section>
    </div>
  )
}
