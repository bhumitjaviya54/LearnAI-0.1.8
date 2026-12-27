import { useEffect, useState, useCallback } from 'react'
import { api } from '../services/api'
export function useLoad(path) {
  const [state, set] = useState({}),
    [tick, setTick] = useState(0)
  const reload = useCallback(() => setTick((v) => v + 1), [])
  useEffect(() => {
    if (!path) return
    let current = true
    const controller = new AbortController()
    api
      .get(path, { signal: controller.signal })
      .then((data) => {
        if (current) set({ path, data })
      })
      .catch((error) => {
        if (current) set({ path, error })
      })
    return () => {
      current = false
      controller.abort()
    }
  }, [path, tick])
  const put = useCallback(
    (value) => set((s) => ({ path, data: typeof value === 'function' ? value(s.data) : value })),
    [path],
  )
  return { ...(state.path === path ? state : {}), reload, put }
}
