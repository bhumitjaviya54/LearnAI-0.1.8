import { useState, useContext, createContext, useRef } from 'react'
import { useNavigate } from 'react-router-dom'
import { UploadCloud, Sparkles, FileUp } from 'lucide-react'
import toast from 'react-hot-toast'
import { Dialog, Button, Empty, Wait, Progress } from './UI'
import { useLoad } from '../hooks/useLoad'
import { api, notify } from '../services/api'
import { useApp } from '../context/AppContext'
import { size } from '../utils'
const Study = createContext()
export const useStudy = () => useContext(Study)
export function StudyProvider({ children }) {
  const [config, set] = useState(null)
  const open = (type, doc) => set({ type, doc })
  return (
    <Study.Provider value={open}>
      {children}
      {config && <StudyDialog key={config.type} {...config} close={() => set(null)} />}
    </Study.Provider>
  )
}
function StudyDialog({ type, doc, close }) {
  const {
    user: { aiReady },
  } = useApp()
  const state = useLoad('/documents')
  const [quizError, setQuizError] = useState('')
  const [busy, setBusy] = useState(false),
    [progress, setProgress] = useState(0)
  const [file, setFile] = useState(null),
    [drag, setDrag] = useState(false)
  const input = useRef(),
    go = useNavigate(),
    open = useStudy()
  const upload = type === 'upload',
    quiz = type === 'quiz'
  const title = upload ? 'Upload document' : quiz ? 'Create quiz' : 'Generate flashcards'
  const options = state.data?.items
  function select(f) {
    setDrag(false)
    if (!f) return
    if (
      !/\.pdf$/i.test(f.name) ||
      f.type !== 'application/pdf' ||
      !f.size ||
      f.size > state.data.maxMB * 1048576
    ) {
      setFile(null)
      toast.error('Choose a PDF up to ' + state.data.maxMB + ' MB.')
      return
    }
    setFile(f)
  }
  async function send(e) {
    e.preventDefault()
    if (busy || (!upload && !aiReady)) return
    setQuizError('')
    setBusy(true)
    setProgress(0)
    const form = new FormData(e.currentTarget)
    try {
      if (upload) {
        form.set('file', file)
        const d = await api.post('/documents/upload', form, {
          onUploadProgress: (e) => setProgress(Math.round((e.loaded * 100) / e.total) || 0),
        })
        toast.success('Document uploaded')
        go('/documents/' + d._id)
      } else {
        const data = Object.fromEntries(form)
        data.count = Number(data.count)
        const result = await api.post('/ai/generate-' + (quiz ? 'quiz' : 'flashcards'), data)
        if (!quiz || result.totalQuestions === data.count)
          toast.success(quiz ? 'Quiz ready' : 'Flashcards ready')
        go(quiz ? '/quizzes/' + result._id : '/flashcards?set=' + result.setId)
      }
      close()
    } catch (e) {
      if (quiz) setQuizError(e.message)
      else notify(e)
    } finally {
      setBusy(false)
    }
  }
  return (
    <Dialog title={title} close={close} busy={busy}>
      {!options ? (
        <Wait state={state} />
      ) : !upload && !options.length ? (
        <Empty
          icon={FileUp}
          title="Start with a PDF"
          body="Upload a document to create study materials."
        >
          <Button onClick={() => open('upload')}>Upload document</Button>
        </Empty>
      ) : (
        <form className="stack" onSubmit={send}>
          {upload ? (
            <>
              <input
                hidden
                ref={input}
                type="file"
                accept="application/pdf,.pdf"
                onChange={(e) => select(e.target.files[0])}
              />
              <button
                type="button"
                className={'drop ' + (drag ? 'over' : '')}
                disabled={busy}
                onClick={() => input.current.click()}
                onDragOver={(e) => {
                  e.preventDefault()
                  setDrag(true)
                }}
                onDragLeave={() => setDrag(false)}
                onDrop={(e) => {
                  e.preventDefault()
                  select(e.dataTransfer.files[0])
                }}
              >
                <UploadCloud size={32} />
                <b>{file ? file.name : 'Drop your PDF here'}</b>
                <span>
                  {file
                    ? size(file.size) + ' · Change file'
                    : 'or click to browse · Up to ' + state.data.maxMB + ' MB'}
                </span>
              </button>
              {busy ? (
                <>
                  <Progress value={progress} />
                  <p>{progress === 100 ? 'Extracting text…' : progress + '% uploaded'}</p>
                </>
              ) : (
                <p className="fine">
                  Choose a PDF with selectable text. Scans need OCR first.{' '}
                  AI tools send text from this document to Google Gemini when you use them.
                </p>
              )}
            </>
          ) : (
            <>
              {aiReady && <p className="fine">Generated from your PDF with Google Gemini.</p>}
              {!aiReady && (
                <p className="fine">Add a Gemini API key on the server to generate study materials.</p>
              )}
              <label>
                Document
                <select name="documentId" defaultValue={doc || options[0]._id}>
                  {options.map((d) => (
                    <option key={d._id} value={d._id}>
                      {d.title}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                Topic <span className="muted font-normal">(optional)</span>
                <input name="topic" placeholder="Cover the whole document" maxLength={120} />
              </label>
              <div className="grid grid-cols-2 gap-4">
                <label>
                  {quiz ? 'Questions' : 'Flashcards'}
                  <select name="count" defaultValue="10">
                    {(quiz ? [5, 10, 15, 20] : [5, 10, 15, 20, 25, 30]).map((n) => (
                      <option key={n}>{n}</option>
                    ))}
                  </select>
                </label>
                <label>
                  Difficulty
                  <select name="difficulty" defaultValue="Medium">
                    <option>Easy</option>
                    <option>Medium</option>
                    <option>Hard</option>
                  </select>
                </label>
              </div>
            </>
          )}
          {quizError && <p className="error" role="alert">{quizError}</p>}
          <Button icon={upload ? FileUp : Sparkles} busy={busy} disabled={upload ? !file : !aiReady}>
            {busy ? (upload ? 'Processing PDF…' : 'Generating…') : title}
          </Button>
        </form>
      )}
    </Dialog>
  )
}
