import toast from 'react-hot-toast'
export const date = (v) =>
  new Date(v).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })
export const time = (v) => new Date(v).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
export const size = (n) =>
  n < 1048576 ? Math.max(1, Math.round(n / 1024)) + ' KB' : (n / 1048576).toFixed(1) + ' MB'
export const duration = (s) => Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0')
export async function copy(text) {
  try {
    await navigator.clipboard.writeText(text)
    toast.success('Copied')
  } catch {
    toast.error('Could not copy. Select the text to copy it manually.')
  }
}
export function download(text) {
  const link = document.createElement('a')
  link.href = URL.createObjectURL(new Blob([text], { type: 'text/markdown;charset=utf-8' }))
  link.download = 'LearnAI-notes.md'
  link.click()
  setTimeout(() => URL.revokeObjectURL(link.href), 1000)
}
