import { useState, useEffect, useRef } from 'react'
import { Link, useParams, useNavigate } from 'react-router-dom'
import {
  ClipboardList,
  Timer,
  Trash2,
  History,
  Sparkles,
  ArrowRight,
  RotateCcw,
  Check,
  X,
  ChevronLeft,
} from 'lucide-react'
import toast from 'react-hot-toast'
import { Button, Icon, Heading, Confirm, Wait, Empty, Progress } from '../components/UI'
import { useStudy } from '../components/StudyTools'
import { useLoad } from '../hooks/useLoad'
import { api, notify } from '../services/api'
import { date, duration, time } from '../utils'
export default function Quizzes({ documentId }) {
  const state = useLoad('/quizzes' + (documentId ? '?documentId=' + documentId : ''))
  const [del, setDel] = useState(null)
  const open = useStudy()
  const action = (
    <Button icon={Sparkles} onClick={() => open('quiz', documentId)}>
      Create quiz
    </Button>
  )
  async function remove() {
    await api.delete('/quizzes/' + del)
    state.reload()
    toast.success('Quiz deleted')
  }
  return (
    <div className="stack page">
      {documentId ? (
        <div className="row flex-wrap">
          <h2>Practice quizzes</h2>
          {action}
        </div>
      ) : (
        <Heading title="Quizzes" subtitle="Test your knowledge and compare attempts.">
          {action}
        </Heading>
      )}
      {!state.data ? (
        <Wait state={state} />
      ) : !state.data.length ? (
        <div className="panel">
          <Empty
            icon={ClipboardList}
            title="Your first quiz starts here"
            body="Choose a PDF, topic and difficulty to get started."
          />
        </div>
      ) : (
        <div className="cardgrid">
          {state.data.map((q) => (
            <article className="panel stack" key={q._id}>
              <div className="row">
                <span className="tile orange">
                  <ClipboardList size={21} />
                </span>
                <Icon
                  label="Delete quiz"
                  icon={Trash2}
                  className="delete"
                  onClick={() => setDel(q._id)}
                />
              </div>
              <div>
                <h3>{q.title}</h3>
                <p className="fine">
                  {q.totalQuestions} {q.totalQuestions === 1 ? 'question' : 'questions'} · {q.difficulty} · {date(q.createdAt)}
                </p>
              </div>
              {q.attempts.length ? (
                <details>
                  <summary className="link">
                    <History className="inline mr-1" size={16} /> History ({q.attempts.length}) · Latest{' '}
                    {q.attempts[0].percentage}%
                  </summary>
                  {q.attempts.map((a) => (
                    <Link key={a._id} className="history" to={'/quizzes/' + q._id + '/results/' + a._id}>
                      <span>
                        {date(a.completedAt)} · {time(a.completedAt)}
                      </span>
                      <b>{a.percentage}% →</b>
                    </Link>
                  ))}
                </details>
              ) : (
                <p className="fine">No attempts yet</p>
              )}
              <Link className="btn secondary mt-auto" to={'/quizzes/' + q._id}>
                {q.attempts.length ? 'Retake quiz' : 'Start quiz'} <ArrowRight size={16} />
              </Link>
            </article>
          ))}
        </div>
      )}
      {del && (
        <Confirm
          title="Delete quiz?"
          body="This removes the quiz and its entire attempt history."
          accept={remove}
          close={() => setDel(null)}
        />
      )}
    </div>
  )
}
export function TakeQuiz() {
  const { id } = useParams(),
    go = useNavigate(),
    url = '/quizzes/' + id
  const state = useLoad(url),
    quiz = state.data
  const [run, startRun] = useState(null),
    [timed, setTimed] = useState(false),
    [remaining, setRemaining] = useState(0)
  const [busy, setBusy] = useState(false),
    [confirm, setConfirm] = useState(false),
    [index, move] = useState(0),
    [answers, setAnswers] = useState([])
  const [failed, setFailed] = useState(false)
  const sending = useRef(false),
    latest = useRef()
  async function start() {
    setBusy(true)
    try {
      const r = await api.post(url + '/start', { timed })
      setAnswers(Array(quiz.totalQuestions).fill(null))
      setRemaining(r.seconds)
      startRun({ ...r, end: Date.now() + r.seconds * 1000 })
    } catch (e) {
      notify(e)
    } finally {
      setBusy(false)
    }
  }
  async function submit() {
    if (sending.current) return
    sending.current = true
    setBusy(true)
    setConfirm(false)
    setFailed(false)
    try {
      const result = await api.post(url + '/submit', { runId: run.runId, selectedAnswers: answers })
      go(url + '/results/' + result._id, { replace: true })
    } catch (e) {
      notify(e)
      setFailed(true)
      sending.current = false
      setBusy(false)
    }
  }
  latest.current = submit
  useEffect(() => {
    if (!run) return
    const warn = (e) => {
      if (!sending.current) {
        e.preventDefault()
        e.returnValue = ''
      }
    }
    window.addEventListener('beforeunload', warn)
    const interval = run.seconds
      ? setInterval(() => {
          const left = Math.max(0, Math.ceil((run.end - Date.now()) / 1000))
          setRemaining(left)
          if (!left) {
            clearInterval(interval)
            latest.current()
          }
        }, 250)
      : null
    return () => {
      clearInterval(interval)
      window.removeEventListener('beforeunload', warn)
    }
  }, [run])
  if (!quiz) return <Wait state={state} />
  if (!run)
    return (
      <section className="panel quizintro stack">
        <span className="tile orange">
          <ClipboardList size={24} />
        </span>
        <h1>{quiz.title}</h1>
        <p>
          {quiz.totalQuestions} {quiz.totalQuestions === 1 ? 'question' : 'questions'} · {quiz.difficulty}
        </p>
        {quiz.requestedQuestions > quiz.totalQuestions && (
          <p className="fine" role="status">
            We could verify {quiz.totalQuestions} of {quiz.requestedQuestions} questions against your PDF.
            Only those questions count toward your score and timer.
          </p>
        )}
        <label className="timerlabel">
          <input type="checkbox" checked={timed} onChange={(e) => setTimed(e.target.checked)} />
          <Timer size={17} /> Set a {quiz.totalQuestions}-minute timer
        </label>
        <p className="fine">
          Stay on this page until you submit.{' '}
          {timed
            ? 'When time runs out, your answers will submit automatically.'
            : 'Review your answers before submitting.'}
        </p>
        <Button busy={busy} onClick={start}>
          Begin quiz <ArrowRight size={16} />
        </Button>
        <Link className="link" to="/quizzes">
          Back to quizzes
        </Link>
      </section>
    )
  const current = quiz.questions[index],
    n = quiz.totalQuestions,
    count = answers.filter((v) => v !== null).length
  return (
    <div className="stack page">
      <Heading title={quiz.title} subtitle={quiz.difficulty + ' · ' + count + ' of ' + n + ' answered'}>
        {timed && (
          <span className="pill flex gap-2 items-center">
            <Timer size={17} />
            {duration(remaining)}
          </span>
        )}
      </Heading>
      <Progress value={(count * 100) / n} />
      <div className="quizgrid">
        <section className="panel stack">
          <p className="eyebrow">
            Question {index + 1} of {n}
          </p>
          <h2>{current.question}</h2>
          {current.options.map((option, i) => (
            <button
              key={i}
              aria-pressed={answers[index] === i}
              disabled={busy || (timed && !remaining)}
              className={'option ' + (answers[index] === i ? 'selected' : '')}
              onClick={() =>
                setAnswers((prev) => prev.map((v, j) => (index === j ? (v === i ? null : i) : v)))
              }
            >
              <b>{'ABCD'[i]}</b>
              {option}
            </button>
          ))}
          <div className="row">
            <Button
              icon={ChevronLeft}
              className="secondary"
              disabled={!index || busy}
              onClick={() => move(index - 1)}
            >
              Previous
            </Button>
            {index < n - 1 ? (
              <Button onClick={() => move(index + 1)}>
                Next <ArrowRight size={16} />
              </Button>
            ) : (
              <Button busy={busy} onClick={() => setConfirm(true)}>
                Submit quiz
              </Button>
            )}
          </div>
        </section>
        <section className="panel stack self-start">
          <h3>Questions</h3>
          <div className="numbers">
            {answers.map((answer, i) => (
              <button
                className={(answer !== null ? 'answered ' : '') + (index === i ? 'current' : '')}
                key={i}
                onClick={() => move(i)}
              >
                {i + 1}
              </button>
            ))}
          </div>
          <p className="fine">{n - count} unanswered</p>
          <Button busy={busy} onClick={() => setConfirm(true)}>
            Submit quiz
          </Button>
          {failed && (
            <p className="fine">
              Retry submission or{' '}
              <Link className="link" to="/quizzes">
                check history
              </Link>{' '}
              if your session has expired.
            </p>
          )}
        </section>
      </div>
      {confirm && (
        <Confirm
          title="Submit quiz?"
          body={
            'You answered ' +
            count +
            ' of ' +
            n +
            (n === 1 ? ' question.' : ' questions.') + ' You won’t be able to change this attempt.'
          }
          action="Submit"
          danger={false}
          close={() => setConfirm(false)}
          accept={submit}
        />
      )}
    </div>
  )
}
export function Result() {
  const { id, attempt } = useParams(),
    open = useStudy()
  const state = useLoad('/quizzes/' + id + '/results?attempt=' + attempt),
    data = state.data
  if (!data) return <Wait state={state} />
  const { percentage: p, score, totalQuestions: n, selectedAnswers: answers } = data
  const missed = answers.filter((a) => a === null).length
  return (
    <div className="stack page">
      <Heading title="Quiz results" subtitle={data.title}>
        <Link to="/quizzes" className="link">
          All quizzes & history
        </Link>
      </Heading>
      <section className="panel summary">
        <div className="ring" style={{ '--value': p + '%' }}>
          <b>{p}%</b>
        </div>
        <div className="stack flex-1">
          <h2>
            {p === 100
              ? 'Perfect score!'
              : p >= 80
                ? 'Great work!'
                : p >= 50
                  ? 'Keep practicing'
                  : 'Review the key concepts and try again'}
          </h2>
          <div className="resultstats">
            {[
              ['Questions', n],
              ['Correct', score],
              ['Incorrect', n - score - missed],
              ['Unanswered', missed],
              ['Time taken', duration(data.timeTaken)],
            ].map(([label, value]) => (
              <div key={label}>
                <strong>{value}</strong>
                <p className="fine">{label}</p>
              </div>
            ))}
          </div>
          <div className="flex gap-2 flex-wrap">
            <Link className="btn" to={'/quizzes/' + id}>
              <RotateCcw size={16} />
              Retake quiz
            </Link>
            <Button className="secondary" icon={Sparkles} onClick={() => open('quiz', data.documentId)}>
              Create another quiz
            </Button>
          </div>
        </div>
      </section>
      <h2>Question review</h2>
      {data.questions.map((q, i) => (
        <section key={i} className="panel stack">
          <h3>
            {i + 1}. {q.question}
          </h3>
          {answers[i] === null && <p className="muted">Unanswered</p>}
          {q.options.map((o, j) => {
            const right = q.correctIndex === j,
              picked = answers[i] === j
            return (
              <div key={j} className={'option ' + (right ? 'right' : picked ? 'wrong' : '')}>
                <b>{'ABCD'[j]}</b>
                <span className="flex-1">{o}</span>
                {picked && <small>Your answer</small>}
                {right ? (
                  <Check size={18} aria-label="Correct" />
                ) : (
                  picked && <X size={18} aria-label="Incorrect" />
                )}
              </div>
            )
          })}
          <div>
            <b>Explanation</b>
            <p>{q.explanation}</p>
          </div>
        </section>
      ))}
    </div>
  )
}
