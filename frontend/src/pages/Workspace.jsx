import { useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { ArrowLeft, MessageCircle, Sparkles, Layers, ClipboardList } from 'lucide-react'
import { useLoad } from '../hooks/useLoad'
import { Wait } from '../components/UI'
import { useApp } from '../context/AppContext'
import PdfReader from '../components/PdfReader'
import { Chat, Actions } from '../components/Assistant'
import Flashcards from './Flashcards'
import Quizzes from './Quizzes'
export default function Workspace() {
  const { user } = useApp()
  const { id } = useParams(),
    state = useLoad('/documents/' + id)
  const [page, setPage] = useState(null),
    [tab, setTab] = useState(0),
    [tools, setTools] = useState(false)
  if (!state.data) return <Wait state={state} />
  const doc = state.data
  function jump(n) {
    setPage(n)
    setTools(false)
  }
  return (
    <div className="workspace">
      <div className="flex items-center gap-3 min-w-0">
        <Link className="icon" to="/documents" aria-label="Back to documents">
          <ArrowLeft size={19} />
        </Link>
        <h2 className="truncate" title={doc.title}>
          {doc.title}
        </h2>
        <span className="ml-auto shrink-0 fine" title={user.aiReady ? user.aiModel : 'Set GEMINI_API_KEY on the server'}>
          {user.aiReady ? 'Gemini' : 'AI offline'}
        </span>
      </div>
      <div className="seg switcher">
        <button className={!tools ? 'on' : ''} onClick={() => setTools(false)}>
          Read PDF
        </button>
        <button className={tools ? 'on' : ''} onClick={() => setTools(true)}>
          Learning tools
        </button>
      </div>
      <div className={'split ' + (tools ? 'showtools' : 'showpdf')}>
        <PdfReader doc={doc} page={page || doc.lastPage} change={setPage} />
        <section className="panel tools">
          <div className="tabs">
            {[
              ['AI Chat', MessageCircle],
              ['AI Actions', Sparkles],
              ['Flashcards', Layers],
              ['Quizzes', ClipboardList],
            ].map(([name, I], i) => (
              <button key={name} className={i === tab ? 'chosen' : ''} onClick={() => setTab(i)}>
                <I size={15} />
                {name}
              </button>
            ))}
          </div>
          <div className="toolchat" hidden={tab !== 0}>
            <Chat id={id} jump={jump} visible={String(tab === 0) + '-' + tools} />
          </div>
          <div className="toolscroll" hidden={tab !== 1}>
            {!user.aiReady && (
              <p className="fine mb-3">Add a Gemini API key on the server to generate notes.</p>
            )}
            <Actions id={id} />
          </div>
          {tab === 2 && (
            <div className="toolscroll">
              <Flashcards documentId={id} />
            </div>
          )}
          {tab === 3 && (
            <div className="toolscroll">
              <Quizzes documentId={id} />
            </div>
          )}
        </section>
      </div>
    </div>
  )
}
