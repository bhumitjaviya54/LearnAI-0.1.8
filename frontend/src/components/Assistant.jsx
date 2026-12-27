import { useEffect, useRef, useState } from 'react'
import {
  Send,
  Trash2,
  Sparkles,
  Copy,
  Download,
  Bookmark,
  RefreshCcw,
  Lightbulb,
  BookOpen,
} from 'lucide-react'
import { useApp } from '../context/AppContext'
import Markdown from 'react-markdown'
import remarkGfm from 'remark-gfm'
import toast from 'react-hot-toast'
import { Icon, Button, Confirm, Wait } from './UI'
import { useLoad } from '../hooks/useLoad'
import { time, copy, download, date } from '../utils'
import { api, notify } from '../services/api'
function Rich({ text }) {
  return (
    <div className="prose">
      <Markdown
        skipHtml
        remarkPlugins={[remarkGfm]}
        components={{ img: () => null, a: ({ children }) => <span>{children}</span> }}
      >
        {text}
      </Markdown>
    </div>
  )
}
const suggestions = [
  'Explain this chapter in simple language.',
  'What are the most important topics?',
  'Give me practice exam questions.',
  'Make short revision notes.',
]
export function Chat({ id, jump, visible }) {
  const {
    user: { aiReady },
  } = useApp()
  const url = '/ai/chat-history/' + id,
    state = useLoad(url)
  const [text, setText] = useState(''),
    [pending, setPending] = useState(''),
    [clear, setClear] = useState(false)
  const scroll = useRef()
  useEffect(() => {
    if (scroll.current) scroll.current.scrollTop = scroll.current.scrollHeight
  }, [state.data, pending, visible])
  async function send(value) {
    const question = value.trim()
    if (!aiReady || !question || pending || !state.data) return
    setPending(question)
    setText('')
    try {
      const messages = await api.post('/ai/chat', { documentId: id, question })
      state.put((old) => [...old, ...messages])
    } catch (e) {
      notify(e)
      setText(question)
    } finally {
      setPending('')
    }
  }
  async function erase() {
    await api.delete(url)
    state.put([])
    toast.success('Conversation cleared')
  }
  if (!state.data) return <Wait state={state} />
  return (
    <div className="chat">
      {!!state.data.length && (
        <div className="row px-4 pt-2">
          <b className="text-sm">Document chat</b>
          <Icon
            icon={Trash2}
            label="Clear conversation"
            disabled={!!pending}
            onClick={() => setClear(true)}
          />
        </div>
      )}
      <div ref={scroll} className="messages" aria-live="polite">
        {!state.data.length && !pending && (
          <div className="chatintro">
            <span className="tile">
              <Sparkles size={24} />
            </span>
            <h2>Ask your PDF</h2>
            <p>
              {aiReady
                ? 'Choose a starting point or type your own question.'
                : 'AI is offline. Configure a Gemini API key on the server to start chatting.'}
            </p>
            {suggestions.map((s) => (
              <button disabled={!aiReady} key={s} onClick={() => send(s)}>
                {s}
              </button>
            ))}
          </div>
        )}
        {state.data.map((m) => (
          <div className={'bubble ' + m.role} key={m._id}>
            <Rich text={m.content} />
            {m.pages?.length > 0 && (
              <div className="flex gap-2 flex-wrap mt-3">
                {m.pages.map((n) => (
                  <button key={n} className="pill" onClick={() => jump(n)}>
                    Page {n}
                  </button>
                ))}
              </div>
            )}
            <div className="flex items-center justify-end gap-2 text-xs mt-1">
              <span>{time(m.timestamp)}</span>
              {m.role === 'assistant' && (
                <Icon label="Copy response" icon={Copy} onClick={() => copy(m.content)} />
              )}
            </div>
          </div>
        ))}
        {pending && (
          <>
            <div className="bubble user whitespace-pre-wrap">{pending}</div>
            <div className="bubble assistant animate-pulse">Reading your document…</div>
          </>
        )}
      </div>
      <div className="composer">
        <form
          onSubmit={(e) => {
            e.preventDefault()
            send(text)
          }}
        >
          <textarea
            rows={2}
            maxLength={2000}
            aria-label="Ask a question"
            disabled={!aiReady}
            placeholder={aiReady ? 'Ask about this PDF…' : 'AI is offline'}
            value={text}
            onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
                e.preventDefault()
                send(text)
              }
            }}
          />
          <Button
            icon={Send}
            aria-label="Send question"
            busy={!!pending}
            disabled={!aiReady || !text.trim()}
          />
        </form>
        <p className="fine text-center">Check important details against your PDF.</p>
      </div>
      {clear && (
        <Confirm
          title="Clear conversation?"
          body="This deletes all messages for this document."
          action="Clear chat"
          close={() => setClear(false)}
          accept={erase}
        />
      )}
    </div>
  )
}
export function Actions({ id }) {
  const {
    user: { aiReady },
  } = useApp()
  const state = useLoad('/ai/notes/' + id),
    [style, setStyle] = useState('Short'),
    [topic, setTopic] = useState(''),
    [busy, setBusy] = useState(''),
    [selected, set] = useState('')
  const note = state.data?.find((n) => n._id === selected) || state.data?.[0]
  const output = useRef()
  async function generate(kind, title) {
    if (!aiReady || busy) return
    setBusy(kind)
    try {
      const result = await api.post('/ai/' + (kind === 'summary' ? 'summary' : 'explain-concept'), {
        documentId: id,
        ...(kind === 'summary' ? { style: title } : { topic: title }),
      })
      state.put((old) => [result, ...old])
      set(result._id)
      toast.success('Added to note history')
      setTimeout(() => output.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' }), 80)
    } catch (e) {
      notify(e)
    } finally {
      setBusy('')
    }
  }
  async function save() {
    try {
      const result = await api.patch('/ai/notes/' + note._id, { saved: !note.saved })
      state.put((old) => old.map((n) => (n._id === note._id ? result : n)))
      toast.success(result.saved ? 'Note saved' : 'Removed from saved notes')
    } catch (e) {
      notify(e)
    }
  }
  if (!state.data) return <Wait state={state} />
  return (
    <div className="stack">
      <section className="panel stack">
        <h3 className="flex gap-2 items-center">
          <BookOpen size={19} />
          Document summary
        </h3>
        <select aria-label="Summary type" value={style} onChange={(e) => setStyle(e.target.value)}>
          {['Short', 'Detailed', 'Exam revision'].map((s) => (
            <option key={s} value={s}>
              {s} summary
            </option>
          ))}
        </select>
        <Button
          icon={Sparkles}
          busy={busy === 'summary'}
          disabled={!!busy || !aiReady}
          onClick={() => generate('summary', style)}
        >
          Generate summary
        </Button>
      </section>
      <form
        className="panel stack"
        onSubmit={(e) => {
          e.preventDefault()
          generate('concept', topic.trim())
        }}
      >
        <h3 className="flex gap-2 items-center">
          <Lightbulb size={19} />
          Explain a concept
        </h3>
        <input
          value={topic}
          onChange={(e) => setTopic(e.target.value)}
          placeholder="Enter a concept from the PDF"
          aria-label="Concept"
          maxLength={200}
          required
        />
        <Button
          className="secondary"
          busy={busy === 'concept'}
          disabled={!!busy || !aiReady || !topic.trim()}
        >
          Explain concept
        </Button>
      </form>
      {note && (
        <section className="stack" ref={output}>
          <label>
            Note history
            <select value={note._id} onChange={(e) => set(e.target.value)}>
              {state.data.map((n) => (
                <option value={n._id} key={n._id}>
                  {n.saved ? '★ ' : ''}
                  {n.title}
                  {n.kind === 'summary' ? ' summary' : ''} · {date(n.createdAt)} {time(n.createdAt)}
                </option>
              ))}
            </select>
          </label>
          <div className="row">
            <button className="link inline-flex gap-1 items-center" onClick={save}>
              <Bookmark fill={note.saved ? 'currentColor' : 'none'} size={16} />
              {note.saved ? 'Saved' : 'Save note'}
            </button>
            <div className="flex">
              <Icon icon={Copy} label="Copy note" onClick={() => copy(note.content)} />
              <Icon icon={Download} label="Download note" onClick={() => download(note.content)} />
              <Icon
                icon={RefreshCcw}
                label="Regenerate"
                disabled={!!busy || !aiReady}
                onClick={() => generate(note.kind, note.title)}
              />
            </div>
          </div>
          <Rich text={note.content} />
        </section>
      )}
    </div>
  )
}
