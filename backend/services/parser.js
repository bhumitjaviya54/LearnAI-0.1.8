import { PDFParse } from 'pdf-parse'

async function readPdf(bytes) {
  const pdf = new PDFParse({ data: bytes, isEvalSupported: false, verbosity: 0 })
  try {
    // getInfo also reads outlines and other unrelated metadata. Only ask for text.
    const batchSize = process.argv[2] === '1' ? 16 : 1
    const initial = await pdf.getText({ first: 1, last: batchSize })
    const { total } = initial
    if (total > 750) throw new RangeError()
    const chunks = []
    let length = 0
    // Check the text budget incrementally instead of constructing one full-document string.
    for (let first = 1; first <= total; first += batchSize) {
      const { pages } = first === 1
        ? initial
        : await pdf.getText({ first, last: Math.min(total, first + batchSize - 1) })
      for (const page of pages) {
        const text = page.text.replace(/\0/g, '').replace(/[ \t]+/g, ' ').trim()
        length += text.length
        if (length > 1500000) throw new RangeError()
        for (let start = 0; start < text.length; start += 2600) {
          const part = text.slice(start, start + 2800).trim()
          if (part) chunks.push({ page: page.num, text: part })
          if (start + 2800 >= text.length) break
        }
      }
    }
    if (length < 15 || !chunks.some((c) => /[\p{L}\p{N}]/u.test(c.text)))
      return { error: 'No readable text found. Run OCR on scanned pages and upload a searchable PDF.' }
    return { chunks, pageCount: total }
  } finally {
    await pdf.destroy()
  }
}

process.once('disconnect', () => process.exit(0))
process.once('message', async (bytes) => {
  let result
  try {
    result = await readPdf(bytes)
  } catch (error) {
    result = {
      error: error instanceof RangeError
        ? 'Split this PDF into smaller files (750 pages or 1.5 million characters maximum).'
        : error.name === 'PasswordException'
          ? 'Remove the PDF password before uploading.'
          : 'This PDF is damaged or unsupported. Try exporting it again.',
    }
  }
  // Cleanup has finished. Exit only after IPC has flushed the full reply.
  if (process.connected) process.send(result, (error) => process.exit(error ? 1 : 0))
})
