import { useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { motion } from 'framer-motion'
import {
  Layers,
  Star,
  Sparkles,
  Check,
  RotateCw,
  ChevronLeft,
  ChevronRight,
  Trash2,
  Shuffle,
  RefreshCcw,
  ArrowRight,
} from 'lucide-react'
import toast from 'react-hot-toast'
import { useStudy } from '../components/StudyTools'
import { useLoad } from '../hooks/useLoad'
import { api, notify } from '../services/api'
import {
  Button,
  Icon,
  Heading,
  Dialog,
  Confirm,
  SearchBox,
  Wait,
  Empty,
  Progress,
} from '../components/UI'
import { date } from '../utils'
export default function Flashcards({ favorites = false, documentId }) {
  const [params] = useSearchParams()
  const state = useLoad('/flashcards' + (documentId ? '/document/' + documentId : ''))
  const documents = useLoad('/documents')
  const [q, search] = useState(''),
    [filter, setFilter] = useState('All cards'),
    [source, setSource] = useState('')
  const [view, setView] = useState(null),
    [auto, setAuto] = useState(params.get('set'))
  const open = useStudy()
  const action = (
    <Button icon={Sparkles} onClick={() => open('cards', documentId)}>
      Generate flashcards
    </Button>
  )
  const cards = state.data?.filter(
    (c) =>
      (!favorites || c.isFavorite) &&
      (!source || c.documentId === source) &&
      {
        'All cards': true,
        Favorites: c.isFavorite,
        Learned: c.isLearned,
        'Review pending': !c.isLearned,
      }[filter] &&
      (
        c.topic +
        ' ' +
        c.question +
        ' ' +
        c.answer +
        ' ' +
        (documents.data?.items.find((d) => d._id === c.documentId)?.title || '')
      )
        .toLowerCase()
        .includes(q.toLowerCase().trim()),
  )
  const sets = Object.values(Object.groupBy(cards || [], (c) => c.setId))
  const active = view || (auto && sets.find((s) => s[0].setId === auto)?.map((c) => c._id))
  const close = () => {
    setAuto(null)
    setView(null)
  }
  return (
    <div className="stack page">
      {documentId ? (
        <div className="row flex-wrap">
          <h2>Card sets</h2>
          {action}
        </div>
      ) : (
        <Heading
          title={favorites ? 'Favorites' : 'Flashcards'}
          subtitle={favorites ? 'Review your starred cards.' : 'Practice one concept at a time.'}
        >
          {action}
        </Heading>
      )}
      <div className="toolbar">
        <SearchBox value={q} onChange={search} placeholder="Search flashcards…" />
        {!documentId && (
          <select
            aria-label="Document filter"
            value={source}
            onChange={(e) => setSource(e.target.value)}
          >
            <option value="">All documents</option>
            {documents.data?.items.map((d) => (
              <option key={d._id} value={d._id}>
                {d.title}
              </option>
            ))}
          </select>
        )}
        <select aria-label="Review status" value={filter} onChange={(e) => setFilter(e.target.value)}>
          {['All cards', ...(favorites ? [] : ['Favorites']), 'Learned', 'Review pending'].map((v) => (
            <option key={v}>{v}</option>
          ))}
        </select>
      </div>
      {!cards ? (
        <Wait state={state} />
      ) : !cards.length ? (
        <section className="panel">
          <Empty
            icon={favorites ? Star : Layers}
            title={favorites ? 'No matching favorites' : 'No cards here yet'}
            body={
              favorites
                ? 'Star a card while studying to save it here.'
                : 'Generate a set from a PDF or adjust your filters.'
            }
          />
        </section>
      ) : (
        <>
          <div className="row">
            <p className="fine">
              {cards.length} cards in {sets.length} {sets.length === 1 ? 'set' : 'sets'}
            </p>
            <button className="link" onClick={() => setView(cards.map((c) => c._id))}>
              Study all
            </button>
          </div>
          <div className="cardgrid">
            {sets.map((s) => {
              const card = s[0],
                learned = s.filter((c) => c.isLearned).length
              return (
                <article className="panel stack" key={card.setId}>
                  <div className="row">
                    <span className="tile blue">
                      <Layers size={21} />
                    </span>
                    <span className="pill">{card.difficulty}</span>
                  </div>
                  <div>
                    <h3>{card.topic}</h3>
                    <p className="fine truncate">
                      {documents.data?.items.find((d) => d._id === card.documentId)?.title} ·{' '}
                      {date(card.createdAt)}
                    </p>
                  </div>
                  <div>
                    <div className="row mb-2">
                      <span className="fine">
                        {learned} of {s.length} learned
                      </span>
                      <span className="fine flex gap-1 items-center">
                        <Star size={14} />
                        {s.filter((c) => c.isFavorite).length}
                      </span>
                    </div>
                    <Progress value={(learned * 100) / s.length} />
                  </div>
                  <Button className="secondary" onClick={() => setView(s.map((c) => c._id))}>
                    Study set <ArrowRight size={15} />
                  </Button>
                </article>
              )
            })}
          </div>
        </>
      )}
      {active?.length > 0 && <Viewer ids={active} state={state} close={close} />}
    </div>
  )
}
function Viewer({ ids, state, close }) {
  const [order, setOrder] = useState(ids),
    [idx, setIdx] = useState(0),
    [flip, setFlip] = useState(false),
    [busy, setBusy] = useState(false),
    [del, setDel] = useState(false)
  const card = state.data.find((c) => c._id === order[idx])
  if (!card) return null
  const path = '/flashcards/' + card._id
  function move(i) {
    setFlip(false)
    setIdx(i)
  }
  function shuffle() {
    const next = [...order]
    for (let i = next.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1))
      ;[next[i], next[j]] = [next[j], next[i]]
    }
    setOrder(next)
    move(0)
  }
  async function patch(fav, learned) {
    setBusy(true)
    try {
      const result = await api.patch(
        path + (fav ? '/favorite' : '/review'),
        fav ? { isFavorite: !card.isFavorite } : { isLearned: learned },
      )
      state.put((all) => all.map((c) => (c._id === card._id ? result : c)))
      if (!fav) {
        toast.success(learned ? 'Marked as learned' : 'Saved for review')
        if (idx < order.length - 1) move(idx + 1)
      }
    } catch (e) {
      notify(e)
    } finally {
      setBusy(false)
    }
  }
  async function remove() {
    await api.delete(path)
    const next = order.filter((id) => id !== card._id)
    if (!next.length) close()
    else {
      setOrder(next)
      move(Math.min(idx, next.length - 1))
    }
    state.put((all) => all.filter((c) => c._id !== card._id))
    toast.success('Card deleted')
  }
  return (
    <Dialog title={card.topic} wide close={close}>
      <div className="stack">
        <div className="row">
          <span className="muted text-sm">
            Card {idx + 1} of {order.length} · {card.difficulty}
          </span>
          <div className="flex">
            <Icon
              icon={Shuffle}
              label="Shuffle cards"
              onClick={shuffle}
              disabled={busy || order.length < 2}
            />
            <Icon
              icon={Star}
              label={card.isFavorite ? 'Remove favorite' : 'Add to favorites'}
              className={card.isFavorite ? 'starred' : ''}
              disabled={busy}
              onClick={() => patch(true)}
            />
            <Icon
              icon={Trash2}
              label="Delete flashcard"
              disabled={busy}
              className="delete"
              onClick={() => setDel(true)}
            />
          </div>
        </div>
        <Progress value={((idx + 1) * 100) / order.length} />
        <button
          key={card._id}
          className="flip"
          onClick={() => setFlip(!flip)}
          aria-label={flip ? 'Show question' : 'Reveal answer'}
        >
          <motion.span
            className="flipinner"
            animate={{ rotateY: flip ? 180 : 0 }}
            initial={false}
            transition={{ duration: 0.38 }}
          >
            {[card.question, card.answer].map((text, i) => (
              <span className={'face ' + (i ? 'back' : '')} key={i} aria-hidden={!!i !== flip}>
                <small>{i ? 'Answer' : 'Question'}</small>
                <span>{text}</span>
                <span className="fine inline-flex gap-2 items-center">
                  <RefreshCcw size={13} /> Tap to flip
                </span>
              </span>
            ))}
          </motion.span>
        </button>
        <div className="row">
          <Icon
            icon={ChevronLeft}
            label="Previous card"
            onClick={() => move(idx - 1)}
            disabled={busy || !idx}
          />
          <span className="fine">
            {card.isLearned ? 'Learned' : 'Review pending'} · {card.reviewCount} reviews
          </span>
          <Icon
            icon={ChevronRight}
            label="Next card"
            onClick={() => move(idx + 1)}
            disabled={busy || idx === order.length - 1}
          />
        </div>
        <div className="flex gap-2 flex-wrap">
          <Button
            className="secondary flex-1"
            icon={RotateCw}
            disabled={busy}
            onClick={() => patch(false, false)}
          >
            Review later
          </Button>
          <Button className="flex-1" icon={Check} disabled={busy} onClick={() => patch(false, true)}>
            Mark learned
          </Button>
        </div>
      </div>
      {del && (
        <Confirm
          title="Delete flashcard?"
          body="This permanently removes the current card."
          accept={remove}
          close={() => setDel(false)}
        />
      )}
    </Dialog>
  )
}
