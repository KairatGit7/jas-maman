import { useEffect, useState } from 'react'

type Resource<T> = { data?: T; error?: unknown; loading: boolean }
export function useResource<T>(load: (signal: AbortSignal) => Promise<T>) {
  const [result, setResult] = useState<Resource<T>>({ loading: true })
  const [retry, setRetry] = useState(0)
  useEffect(() => {
    const controller = new AbortController()
    setResult({ loading: true })
    void load(controller.signal).then(data => {
      if (!controller.signal.aborted) setResult({ data, loading: false })
    }).catch(error => {
      if (!controller.signal.aborted) setResult({ error, loading: false })
    })
    return () => controller.abort()
  }, [load, retry])
  return { ...result, refresh: () => setRetry(value => value + 1) }
}
