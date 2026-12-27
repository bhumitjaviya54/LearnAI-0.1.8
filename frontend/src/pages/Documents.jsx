import { useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import {
  List,
  LayoutGrid,
  Trash2,
  Upload,
  Files,
  Layers,
  ClipboardList,
  ArrowUpRight,
} from 'lucide-react'
import toast from 'react-hot-toast'
import { useLoad } from '../hooks/useLoad'
import { Button, Icon, Heading, Empty, Wait, SearchBox, PdfIcon, Confirm } from '../components/UI'
import { useStudy } from '../components/StudyTools'
import { api } from '../services/api'
import { date, size } from '../utils'
export function DocRow({ doc: d, refresh, grid = false }) {
  const [remove, set] = useState(false)
  const to = '/documents/' + d._id
  async function del() {
    await api.delete(to)
    toast.success('Document deleted')
    refresh()
  }
  return (
    <article className={grid ? 'doc panel' : 'docrow'}>
      <div className="docmain">
        <PdfIcon />
        <div className="min-w-0">
          <Link to={to} title={d.title} className="docname">
            {d.title}
          </Link>
          <p className="fine">
            {date(d.createdAt)} · {size(d.fileSize)}
          </p>
        </div>
      </div>
      {d.cardCount !== undefined && (
        <div className="doccounts">
          <span>
            <Layers size={15} />
            {d.cardCount} cards
          </span>
          <span>
            <ClipboardList size={15} />
            {d.quizCount} quizzes
          </span>
        </div>
      )}
      <div className="flex items-center gap-2">
        <Link to={to} aria-label={'Open ' + d.title} className="openlink">
          Open <ArrowUpRight size={15} />
        </Link>
        <Icon icon={Trash2} label={'Delete ' + d.title} className="delete" onClick={() => set(true)} />
      </div>
      {remove && (
        <Confirm
          title="Delete document?"
          body={
            '“' +
            d.title +
            '” and all its cards, quizzes, attempts, notes and messages will be permanently deleted.'
          }
          close={() => set(false)}
          accept={del}
        />
      )}
    </article>
  )
}
export default function Documents() {
  const [params] = useSearchParams(),
    [q, search] = useState(params.get('q') || ''),
    [grid, setGrid] = useState(true),
    [sort, setSort] = useState('Newest')
  const state = useLoad('/documents'),
    open = useStudy()
  const items = state.data?.items.filter((d) => d.title.toLowerCase().includes(q.trim().toLowerCase()))
  items?.sort((a, b) =>
    sort === 'Name'
      ? a.title.localeCompare(b.title)
      : (sort === 'Newest' ? 1 : -1) * (Date.parse(b.createdAt) - Date.parse(a.createdAt)),
  )
  const upload = (
    <Button icon={Upload} onClick={() => open('upload')}>
      Upload document
    </Button>
  )
  return (
    <div className="stack page">
      <Heading title="My Documents" subtitle="Open a PDF to study, chat or make notes.">
        {upload}
      </Heading>
      <div className="toolbar">
        <SearchBox value={q} onChange={search} />
        <select aria-label="Sort documents" value={sort} onChange={(e) => setSort(e.target.value)}>
          <option>Newest</option>
          <option>Oldest</option>
          <option>Name</option>
        </select>
        <div className="seg">
          <Icon
            icon={LayoutGrid}
            label="Grid view"
            className={grid ? 'on' : ''}
            onClick={() => setGrid(true)}
          />
          <Icon
            icon={List}
            label="List view"
            className={!grid ? 'on' : ''}
            onClick={() => setGrid(false)}
          />
        </div>
      </div>
      {!items ? (
        <Wait state={state} />
      ) : !items.length ? (
        <div className="panel">
          <Empty
            icon={Files}
            title={q ? 'No matching documents' : 'Your library is ready'}
            body={q ? 'Try a different document name.' : 'Upload your first PDF to start learning.'}
          >
            {q ? <Button onClick={() => search('')}>Clear search</Button> : upload}
          </Empty>
        </div>
      ) : (
        <div className={grid ? 'cardgrid' : 'panel list'}>
          {items.map((d) => (
            <DocRow key={d._id} doc={d} refresh={state.reload} grid={grid} />
          ))}
        </div>
      )}
    </div>
  )
}
