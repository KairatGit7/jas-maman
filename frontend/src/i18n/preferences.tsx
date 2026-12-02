import { createContext, useContext, useEffect, useState, type ReactNode } from 'react'
import kk from './kk.json'
import ru from './ru.json'
import { ApiError } from '../api/errors'

type Lang = 'kk' | 'ru'
export type Message = keyof typeof kk
type Vars = Record<string, string | number>
const localClock = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'Asia/Qyzylorda', day: 'numeric', month: 'numeric', year: 'numeric',
  hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
})
const messages: Record<Lang, Record<Message, string>> = { kk, ru }
const prefs = createContext<{
  lang: Lang; setLang: (lang: Lang) => void;
  t: (key: Message, vars?: Vars) => string; number: (value: number) => string;
  date: (value: string, time?: boolean | 'long') => string;
} | null>(null)
function read(key: string) {
  try { return localStorage.getItem(`jas-maman:${key}`) } catch { return null }
}
function save(key: string, value: string) {
  try { localStorage.setItem(`jas-maman:${key}`, value) } catch { /* Preferences remain available for this page. */ }
}
export function Preferences({ children }: { children: ReactNode }) {
  const [lang, setLanguage] = useState<Lang>(() => read('language') === 'ru' ? 'ru' : 'kk')
  useEffect(() => { document.documentElement.lang = lang; save('language', lang) }, [lang])
  const locale = lang === 'kk' ? 'kk-KZ' : 'ru-KZ'
  return <prefs.Provider value={{
    lang, setLang: setLanguage,
    t: (key, vars) => messages[lang][key].replace(/\{(\w+)\}/g, (match, name: string) => String(vars?.[name] ?? match)),
    number: value => new Intl.NumberFormat(locale).format(value),
    date: (value, time) => {
      const date = new Date(value.length === 10 ? value + 'T12:00:00+05:00' : value)
      if (Number.isNaN(date.valueOf())) return messages[lang].noDate
      const parts = Object.fromEntries(localClock.formatToParts(date).map(part => [part.type, part.value]))
      const month = messages[lang][time ? 'months' : 'monthsShort'].split('|')[Number(parts.month) - 1]
      const day = `${Number(parts.day)} ${month}`
      if (time === 'long') return `${day} ${parts.year}`
      return time ? `${day} ${parts.year}, ${parts.hour}:${parts.minute}` : day
    },
  }}>{children}</prefs.Provider>
}
export function useText() {
  const ctx = useContext(prefs)
  if (!ctx) throw new Error('Missing preferences provider')
  return ctx
}
export function errorMessage(error: unknown, context?: 'login'): Message {
  if (!(error instanceof ApiError)) return 'serverError'
  if (error.status === 401) return context === 'login' ? 'invalidLogin' : 'sessionExpired'
  if (error.status === 403) return error.code === 'ACCOUNT_BLOCKED' ? 'blockedError' : 'forbidden'
  if (error.status === 404) return 'missing'
  if (error.status === 409) {
    if (error.code === 'REQUEST_ALREADY_CLOSED') return 'requestAlreadyClosed'
    if (error.code === 'WORK_ALREADY_REVIEWED') return 'workAlreadyReviewed'
    return 'conflict'
  }
  if (error.status === 413) return 'payloadTooLarge'
  if (error.status === 422) return 'invalidData'
  if (error.status === 429) return 'rateLimit'
  return error.status === 0 ? 'unavailable' : 'serverError'
}
