import { useEffect, useRef, useState, useMemo } from 'react'
import { Document, Page, pdfjs } from 'react-pdf'
import 'react-pdf/dist/Page/TextLayer.css'
import 'react-pdf/dist/Page/AnnotationLayer.css'
import { ChevronLeft, ChevronRight, Minus, Plus, Maximize2, Minimize2, Download } from 'lucide-react'
import { Icon, Loading } from './UI'
import { fileUrl, api, notify } from '../services/api'
pdfjs.GlobalWorkerOptions.workerSrc = new URL(
  'pdfjs-dist/build/pdf.worker.min.mjs',
  import.meta.url,
).toString()
const options = {
  isEvalSupported: false,
  cMapUrl: '/cmaps/',
  standardFontDataUrl: '/standard_fonts/',
  wasmUrl: '/wasm/',
}
export default function PdfReader({ doc, page, change }) {
  const ref = useRef(),
    area = useRef()
  const [zoom, setZoom] = useState(1),
    [width, setWidth] = useState(0),
    [full, setFull] = useState(false),
    [input, setInput] = useState(String(page))
  const file = useMemo(() => ({ url: fileUrl(doc._id), withCredentials: true }), [doc._id])
  useEffect(() => {
    const observer = new ResizeObserver(([e]) => {
      if (e.contentRect.width) setWidth(Math.max(180, e.contentRect.width - 24))
    })
    observer.observe(area.current)
    return () => observer.disconnect()
  }, [])
  useEffect(() => {
    setInput(String(page))
    area.current.scrollTo(0, 0)
    api.patch('/documents/' + doc._id + '/progress', { page }).catch(notify)
  }, [page, doc._id])
  useEffect(() => {
    const escape = (e) => {
      if (e.key === 'Escape') setFull(false)
    }
    window.addEventListener('keydown', escape)
    return () => window.removeEventListener('keydown', escape)
  }, [])
  function jump() {
    const n = Number(input)
    if (Number.isInteger(n) && n > 0 && n <= doc.pageCount) change(n)
    else setInput(String(page))
  }
  return (
    <section ref={ref} className={'reader panel ' + (full ? 'full' : '')}>
      <div className="readerbar">
        <Icon
          icon={ChevronLeft}
          label="Previous page"
          disabled={page <= 1}
          onClick={() => change(page - 1)}
        />
        <input
          value={input}
          inputMode="numeric"
          aria-label="Page number"
          onChange={(e) => setInput(e.target.value)}
          onBlur={jump}
          onKeyDown={(e) => {
            if (e.key === 'Enter') e.target.blur()
          }}
        />
        <span>/ {doc.pageCount}</span>
        <Icon
          icon={ChevronRight}
          label="Next page"
          disabled={page >= doc.pageCount}
          onClick={() => change(page + 1)}
        />
        <span className="grow" />
        <Icon
          icon={Minus}
          label="Zoom out"
          disabled={zoom <= 0.5}
          onClick={() => setZoom((z) => z - 0.25)}
        />
        <span>{Math.round(zoom * 100)}%</span>
        <Icon
          icon={Plus}
          label="Zoom in"
          disabled={zoom >= 3}
          onClick={() => setZoom((z) => z + 0.25)}
        />
        <Icon
          icon={full ? Minimize2 : Maximize2}
          label={full ? 'Exit fullscreen' : 'Fullscreen'}
          onClick={() => setFull(!full)}
        />
        <a
          className="icon"
          href={file.url}
          download={doc.fileName}
          aria-label="Download PDF"
          title="Download PDF"
        >
          <Download size={17} />
        </a>
      </div>
      <div ref={area} className="pdfarea">
        <Document
          file={file}
          options={options}
          loading={<Loading />}
          error={<p>Preview unavailable. Download your PDF to open it locally.</p>}
        >
          {width > 0 && (
            <Page
              pageNumber={page}
              width={Math.round(width * zoom)}
              devicePixelRatio={Math.min(window.devicePixelRatio, 1.8)}
              renderAnnotationLayer={false}
              loading={<Loading />}
            />
          )}
        </Document>
      </div>
    </section>
  )
}
