import { useEffect, useRef, useState } from 'react'
import {
  X,
  Search,
  Eye,
  EyeOff,
  LoaderCircle,
  FileText,
  BookOpen,
  AlertCircle,
  ChevronRight,
} from 'lucide-react'
import { Link } from 'react-router-dom'
import { notify } from '../services/api'
export const Brand = () => (
  <span className="brand">
    <img width="36" height="36" src="/mark.svg" alt="" />
    Learn<span>AI</span>
  </span>
)
export function Avatar({ user }) {
  const [failed, setFailed] = useState(null)
  return user.profileImage && failed !== user.profileImage ? (
    <img alt="" className="avatar" referrerPolicy="no-referrer" src={user.profileImage} onError={() => setFailed(user.profileImage)} />
  ) : (
    <span className="avatar">
      {user.name
        .split(/\s+/)
        .slice(0, 2)
        .map((s) => s[0])
        .join('')
        .toUpperCase()}
    </span>
  )
}
export function Icon({ icon: Icon, label, className = '', ...props }) {
  return (
    <button type="button" className={'icon ' + className} aria-label={label} title={label} {...props}>
      <Icon size={18} />
    </button>
  )
}
export function Button({ icon: I, busy, children, className = '', disabled, ...props }) {
  return (
    <button className={'btn ' + className} disabled={busy || disabled} {...props}>
      {busy ? <LoaderCircle className="animate-spin" size={17} /> : I && <I size={17} />} {children}
    </button>
  )
}
export const PdfIcon = () => (
  <span className="pdficon">
    <FileText size={24} />
    <b>PDF</b>
  </span>
)
export const More = ({ to, children = 'View all' }) => (
  <Link className="link inline-flex items-center" to={to}>
    {children}
    <ChevronRight size={15} />
  </Link>
)
export const Heading = ({ title, subtitle, children }) => (
  <header className="row flex-wrap pageheading">
    <div>
      <h1>{title}</h1>
      {subtitle && <p>{subtitle}</p>}
    </div>
    {children}
  </header>
)
export const Progress = ({ value }) => (
  <div className="progress">
    <div style={{ width: Math.min(100, value || 0) + '%' }} />
  </div>
)
export function Password({ label = 'Password', name = 'password', autoComplete = 'new-password' }) {
  const [show, toggle] = useState(false)
  return (
    <div className="field">
      <label htmlFor={name}>{label}</label>
      <div className="relative">
        <input
          className="pr-12!"
          id={name}
          name={name}
          type={show ? 'text' : 'password'}
          required
          minLength={8}
          maxLength={72}
          autoComplete={autoComplete}
          placeholder={
            autoComplete === 'current-password' ? 'Enter your password' : 'At least 8 characters'
          }
        />
        <Icon
          icon={show ? EyeOff : Eye}
          label={(show ? 'Hide ' : 'Show ') + label.toLowerCase()}
          className="inside"
          onClick={() => toggle(!show)}
        />
      </div>
    </div>
  )
}
export function SearchBox({ value, onChange, placeholder = 'Search documents…' }) {
  return (
    <div className="search">
      <Search size={17} />
      <input
        type="search"
        aria-label={placeholder}
        placeholder={placeholder}
        value={value}
        onChange={(e) => onChange(e.target.value)}
      />
    </div>
  )
}
export function Empty({ icon: I = BookOpen, title, body, children }) {
  return (
    <div className="empty">
      <span className="tile">
        <I size={25} />
      </span>
      <h3>{title}</h3>
      <p>{body}</p>
      {children}
    </div>
  )
}
export function Loading() {
  return (
    <div className="grid gap-3 w-full" role="status" aria-label="Loading">
      <div className="skeleton" />
      <div className="skeleton w-2/3" />
      <div className="skeleton w-4/5" />
    </div>
  )
}
export function Wait({ state }) {
  return state.error ? (
    <Empty icon={AlertCircle} title="Couldn’t load this page" body={state.error.message}>
      <Button onClick={state.reload}>Try again</Button>
    </Empty>
  ) : (
    <Loading />
  )
}
export function Dialog({ title, close, children, busy = false, wide = false }) {
  const ref = useRef()
  useEffect(() => {
    const el = ref.current
    el.showModal()
    return () => el.close()
  }, [])
  return (
    <dialog
      ref={ref}
      aria-label={title}
      className={wide ? 'wide' : ''}
      onCancel={(e) => {
        e.preventDefault()
        if (!busy) close()
      }}
      onClick={(e) => {
        if (!busy && e.target === ref.current) close()
      }}
    >
      <div className="dialog-body">
        <div className="row mb-5">
          <h2 className="truncate">{title}</h2>
          <Icon icon={X} label="Close" onClick={close} disabled={busy} />
        </div>
        {children}
      </div>
    </dialog>
  )
}
export function Confirm({ title, body, action = 'Delete', close, accept, danger = true }) {
  const [busy, set] = useState(false)
  async function run() {
    set(true)
    try {
      await accept()
      close()
    } catch (e) {
      notify(e)
    } finally {
      set(false)
    }
  }
  return (
    <Dialog title={title} close={close} busy={busy}>
      <p>{body}</p>
      <div className="flex justify-end gap-3 mt-6">
        <Button className="secondary" disabled={busy} onClick={close}>
          Cancel
        </Button>
        <Button busy={busy} className={danger ? 'danger' : ''} onClick={run}>
          {action}
        </Button>
      </div>
    </Dialog>
  )
}
