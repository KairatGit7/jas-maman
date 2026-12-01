import { api } from '../api/client'
import { ApiError } from '../api/errors'
import type { LoginInput, RegisterInput, SessionUser } from '../types/api'

async function session(path: '/api/auth/login' | '/api/auth/me', body?: LoginInput, signal?: AbortSignal) {
  const user = await api<SessionUser>({ path, body, signal, method: body ? 'POST' : 'GET' })
  if (!user || (user.role !== 'admin' && user.role !== 'specialist') ||
      [user.id, user.fullName, user.username].some(value => typeof value !== 'string' || !value)) {
    throw new ApiError(502)
  }
  return user
}

export const authService = {
  login: (body: LoginInput) => session('/api/auth/login', body),
  register: (body: RegisterInput) => api<SessionUser>({ path: '/api/auth/register', method: 'POST', body }),
  me: (signal?: AbortSignal) => session('/api/auth/me', undefined, signal),
  logout: () => api<void>({ path: '/api/auth/logout', method: 'POST' }),
  recoverPassword: (email: string) =>
    api({ path: '/api/password/recover', method: 'POST', body: { email }, legacyCabinet: true }),
  resetPassword: (token: string, password: string) =>
    api<void>({ path: '/api/password/reset', method: 'POST', body: { token, password }, legacyCabinet: true }),
}
