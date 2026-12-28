import axios from 'axios'
import toast from 'react-hot-toast'
export const base = (import.meta.env.VITE_API_BASE_URL || '/api').replace(/\/$/, '')
export const api = axios.create({
  baseURL: base,
  withCredentials: true,
  timeout: 420000,
  headers: { 'X-LearnAI': '1' },
})
api.interceptors.response.use(
  (r) => r.data,
  (e) => {
    if (e.response?.status === 401 && !['/auth/login', '/auth/google', '/auth/google/preview'].includes(e.config?.url))
      window.dispatchEvent(new Event('signed-out'))
    const error = new Error(e.response?.data?.message || 'Unable to reach LearnAI. Check your connection and try again.')
    error.status = e.response?.status
    return Promise.reject(error)
  },
)
export const notify = (e) => toast.error(e.message)
export const fileUrl = (id) => base + '/documents/' + id + '/file'
