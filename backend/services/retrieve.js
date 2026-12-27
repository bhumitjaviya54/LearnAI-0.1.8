// Page-aware lexical ranking with inverse document frequency and coverage samples.
const words = (s) =>
  s
    .toLowerCase()
    .match(/[\p{L}\p{M}\p{N}]+/gu)
    ?.filter((t) => t.length > 1) || []
export function retrieve(chunks, query = '', history = '', maxPassages = 24) {
  if (chunks.length <= maxPassages) return chunks
  const terms = [...new Set(words(query + ' ' + history))].slice(0, 80)
  const primary = new Set(words(query))
  const freq = new Map()
  const occurrences = chunks.map(({ text }) => {
    const counts = new Map()
    for (const word of words(text)) counts.set(word, (counts.get(word) || 0) + 1)
    for (const t of terms) if (counts.has(t)) freq.set(t, 1 + (freq.get(t) || 0))
    return counts
  })
  const rank = occurrences.map((map, i) => ({
    i,
    score: terms.reduce(
      (s, t) =>
        s +
        Math.log1p(map.get(t) || 0) *
          Math.log((chunks.length + 1) / ((freq.get(t) || 0) + 1)) *
          (primary.has(t) ? 3 : 1),
      0,
    ),
  }))
  const selected = new Set(
    rank
      .filter((r) => r.score > 0)
      .sort((a, b) => b.score - a.score)
      .slice(0, Math.floor(maxPassages * 0.6))
      .map((r) => r.i),
  )
  const remaining = maxPassages - selected.size
  for (let i = 0; i < remaining; i++)
    selected.add(Math.round((i * (chunks.length - 1)) / Math.max(1, remaining - 1)))
  return [...selected].sort((a, b) => a - b).map((i) => chunks[i])
}
export function batches(chunks, size = 220000) {
  const groups = []
  let length = 0
  for (const c of chunks) {
    if (!groups.length || length + c.text.length > size) {
      groups.push([])
      length = 0
    }
    groups.at(-1).push(c)
    length += c.text.length
  }
  return groups
}
