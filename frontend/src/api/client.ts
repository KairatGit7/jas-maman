import { ApiError } from './errors'

type Method = 'GET' | 'POST' | 'PATCH' | 'PUT' | 'DELETE'
export interface ApiRequest {
  path: `/api/${string}`
  method?: Method
  body?: object
  response?: 'blob'
  legacyCabinet?: boolean
  query?: Record<string, string | number>
  timeoutMs?: number
  signal?: AbortSignal
}

export const isDemo = __JAS_DEMO__

const base = import.meta.env.VITE_API_BASE_URL?.trim().replace(/\/+$/, '') || ''
let csrfToken = ''
const expired = new EventTarget()
export const onSessionExpired = (handler: EventListener) => {
  expired.addEventListener('expired', handler)
  return () => expired.removeEventListener('expired', handler)
}

async function http<T>({ path, method = 'GET', body, query, signal, timeoutMs = 12000, response: format, legacyCabinet }: ApiRequest): Promise<T> {
  const url = new URL(base + path, window.location.origin)
  if (url.username || url.password || (url.protocol !== 'https:' && !(url.protocol === 'http:' && (import.meta.env.DEV || url.origin === window.location.origin)))) {
    throw new ApiError(0)
  }
  for (const [key, value] of Object.entries(query ?? {})) url.searchParams.set(key, String(value))
  const headers = new Headers({ Accept: format === 'blob' ? '*/*' : 'application/json' })
  const requestBody = body instanceof FormData ? body : body ? JSON.stringify(body) : undefined
  if (requestBody && typeof requestBody === 'string') headers.set('Content-Type', 'application/json')
  if (legacyCabinet) headers.set('X-Zhas-Request', '1')
  if (method !== 'GET' && csrfToken) headers.set('X-CSRF-Token', csrfToken)
  const timeout = AbortSignal.timeout(timeoutMs)
  const response = await fetch(url, {
    method, headers, body: requestBody,
    signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
    credentials: 'include', cache: 'no-store', redirect: 'error',
  })
  const nextToken = response.headers.get('X-CSRF-Token')
  if (nextToken !== null && !signal?.aborted) csrfToken = nextToken
  if (response.status === 204) return undefined as T
  if (response.ok && format === 'blob') return await response.blob() as T
  const json = response.headers.get('Content-Type')?.includes('application/json')
    ? await response.json().catch(() => null) : null
  if (!response.ok) {
    const error = json?.error
    throw new ApiError(response.status, typeof error?.code === 'string' ? error.code : '', error?.fields ?? {})
  }
  if (json === null) throw new ApiError(502)
  return json as T
}

export async function api<T>(request: ApiRequest): Promise<T> {
  try {
    if (__JAS_DEMO__) {
      const { mockRequest } = await import('../mocks/adapter')
      return await mockRequest(request) as T
    }
    return await http<T>(request)
  } catch (error) {
    if (request.signal?.aborted) throw error
    if (error instanceof ApiError) {
      if (error.status === 401 && !['/api/auth/login', '/api/auth/register', '/api/auth/me', '/api/auth/logout'].includes(request.path)) {
        expired.dispatchEvent(new Event('expired'))
      }
      throw error
    }
    throw new ApiError(0)
  }
}
