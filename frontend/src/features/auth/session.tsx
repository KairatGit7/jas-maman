import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react'
import { onSessionExpired } from '../../api/client'
import { ApiError } from '../../api/errors'
import { errorMessage, type Message } from '../../i18n/preferences'
import { authService } from '../../services/auth'
import type { LoginInput, SessionUser } from '../../types/api'

type Session = { phase: 'checking' | 'guest' | 'authenticated' | 'error'; user?: SessionUser; notice?: Message }
const context = createContext<(Session & {
  login: (input: LoginInput) => Promise<void>; logout: () => Promise<void>; check: () => void
}) | null>(null)
export const homeFor = (user: SessionUser) => user.role === 'admin' ? '/admin' : '/dashboard'

export function SessionProvider({children}: { children: ReactNode }) {
  const [session, setSession] = useState<Session>({ phase: 'checking' })
  const running = useRef<AbortController | null>(null)
  const check = useCallback((background = false) => {
    running.current?.abort()
    const controller = new AbortController()
    running.current = controller
    if (!background) setSession(previous => ({ phase: 'checking', notice: previous.notice }))
    void authService.me(controller.signal).then(user => {
      if (!controller.signal.aborted) setSession({ phase: 'authenticated', user })
    }).catch(error => {
      if (controller.signal.aborted) return
      if (error instanceof ApiError && (error.status === 401 || error.status === 403)) {
        setSession(previous => ({ phase: 'guest', notice: previous.user ? 'sessionExpired' :
          error.status === 403 ? errorMessage(error) : previous.notice }))
      } else if (!background) {
        setSession({ phase: 'error', notice: errorMessage(error) })
      }
    })
  }, [])

  useEffect(() => {
    check()
    const unsubscribe = onSessionExpired(() => {
      setSession({ phase: 'checking', notice: 'sessionExpired' })
      check()
    })
    return () => { running.current?.abort(); unsubscribe() }
  }, [check])
  useEffect(() => {
    if (session.phase !== 'authenticated') return
    const onVisible = () => { if (document.visibilityState === 'visible') check(true) }
    window.addEventListener('focus', onVisible)
    const timer = window.setInterval(onVisible, 60000)
    return () => { window.removeEventListener('focus', onVisible); window.clearInterval(timer) }
  }, [check, session.phase])
  return <context.Provider value={{ ...session, check,
    login: async input => {
      running.current?.abort()
      const user = await authService.login(input)
      setSession({ phase: 'authenticated', user })
    },
    logout: async () => {
      running.current?.abort()
      try { await authService.logout() } catch (error) {
        if (!(error instanceof ApiError) || error.status !== 401) throw error
      }
      running.current?.abort()
      setSession({ phase: 'checking' })
      check()
    },
  }}>{children}</context.Provider>
}

export function useSession() {
  const session = useContext(context)
  if (!session) throw new Error('Missing session provider')
  return session
}
