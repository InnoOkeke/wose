import { useCallback, useEffect, useRef, useState } from 'react'
import { formatError } from '../utils/format-error'

export interface AsyncState<T> {
  data: T | null
  error: string | null
  loading: boolean
  refreshing: boolean
  reload: () => Promise<void>
  refresh: () => Promise<void>
}

// Runs an async loader, tracks loading/error, and supports pull-to-refresh.
// `deps` re-run the loader. Pass `enabled: false` to wait for inputs.
export function useAsync<T>(loader: () => Promise<T>, deps: unknown[], enabled = true): AsyncState<T> {
  const [data, setData] = useState<T | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(enabled)
  const [refreshing, setRefreshing] = useState(false)
  const run = useRef(0)

  // eslint-disable-next-line react-hooks/exhaustive-deps
  const load = useCallback(loader, deps)

  const exec = useCallback(
    async (mode: 'load' | 'refresh') => {
      const id = ++run.current
      if (mode === 'load') setLoading(true)
      else setRefreshing(true)
      setError(null)
      try {
        const result = await load()
        if (id === run.current) setData(result)
      } catch (e) {
        if (id === run.current) setError(formatError(e))
      } finally {
        if (id === run.current) {
          setLoading(false)
          setRefreshing(false)
        }
      }
    },
    [load],
  )

  useEffect(() => {
    if (!enabled) {
      setLoading(false)
      return
    }
    setData(null)
    void exec('load')
  }, [exec, enabled])

  return {
    data,
    error,
    loading,
    refreshing,
    reload: () => exec('load'),
    refresh: () => exec('refresh'),
  }
}

export function useDebounced<T>(value: T, ms: number): T {
  const [v, setV] = useState(value)
  useEffect(() => {
    const t = setTimeout(() => setV(value), ms)
    return () => clearTimeout(t)
  }, [value, ms])
  return v
}
