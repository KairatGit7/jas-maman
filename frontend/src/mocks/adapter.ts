import type { ApiRequest } from '../api/client'
import { ApiError } from '../api/errors'
import { cleanRegistration, registrationErrors } from '../features/auth/validation'
import type { LoginInput, Page, RegisterInput, RequestRecord, SessionUser, SpecialistDetail } from '../types/api'
import { addedRequests, workspaceMock, workspaceProfile } from './workspace'

type DemoUser = SessionUser & {
  displayName: string
  email: string
  status: SpecialistDetail['status']
  registeredAt: string
  salt: string
  verifier: string
}
const fixture = [
  ['Айдана Серікқызы Нұрланова', 'Айдана Нұрланова', 'demo.specialist'],
  ['Ержан Маратұлы Әлиев', 'Ержан Әлиев', 'demo.erzhan'],
  ['Дана Асқарқызы Бекова', 'Дана Бекова', 'demo.dana'],
  ['Мирас Ермекұлы Сапаров', 'Мирас Сапаров', 'demo.miras'],
  ['Аружан Қайратқызы Сейітова', 'Аружан Сейітова', 'demo.aruzhan'],
  ['Нұрсұлтан Болатұлы Омаров', 'Нұрсұлтан Омаров', 'demo.nursultan'],
  ['Әсел Дәуренқызы Қасымова', 'Әсел Қасымова', 'demo.assel'],
  ['Арман Талғатұлы Жүнісов', 'Арман Жүнісов', 'demo.arman'],
  ['Жанель Алмасқызы Төлегенова', 'Жанель Төлегенова', 'demo.zhanel'],
  ['Диас Бекзатұлы Мұратов', 'Диас Мұратов', 'demo.dias'],
]
const adminFixture = ['Мадина Ерланқызы Ахметова', 'Мадина Ахметова', 'demo.admin']
const pass = 'JasMaman!2026'
const prefix = 'jas-maman-demo:v1:'
const clock = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Qyzylorda', year: 'numeric', month: '2-digit', day: '2-digit' })
const day = (date: Date | string) => clock.format(new Date(date))
const ago = (days: number, hours = 10) => new Date(`${day(new Date(Date.now() - days * 86400000))}T${String(hours).padStart(2, '0')}:10:00+05:00`).toISOString()
function datesFor(period: unknown) {
  const length = period === 'day' ? 1 : period === 'month' ? 30 : 7
  return Array.from({ length }, (_, i) => day(ago(length - i - 1)))
}
async function hash(salt: string, password: string) {
  const encoder = new TextEncoder()
  const key = await crypto.subtle.importKey('raw', encoder.encode(password), 'PBKDF2', false, ['deriveBits'])
  const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', salt: encoder.encode(salt), iterations: 100000, hash: 'SHA-256' }, key, 256)
  return Array.from(new Uint8Array(bits), byte => byte.toString(16).padStart(2, '0')).join('')
}
async function makeUser(data: RegisterInput, displayName: string, role: SessionUser['role'], registeredAt: string): Promise<DemoUser> {
  const { password, ...profile } = data
  const salt = crypto.randomUUID()
  return { ...profile, displayName, role, registeredAt, id: crypto.randomUUID(), status: 'active', salt, verifier: await hash(salt, password) }
}
function read<T>(key: string, fallback: T): T {
  try { return JSON.parse(sessionStorage.getItem(prefix + key) ?? 'null') ?? fallback } catch { return fallback }
}
const write = (key: string, value: unknown) => sessionStorage.setItem(prefix + key, JSON.stringify(value))
type DemoActivity = Record<string, Record<string, number>>
function addActivity(userId: string, action: string, points: number) {
  const key = `activity:${userId}`
  const recent = datesFor('week')
  const saved = Object.fromEntries(Object.entries(read<DemoActivity>(key, {})).filter(([date]) => recent.includes(date)))
  const today = recent[recent.length - 1]
  saved[today] = { ...saved[today], [action]: points }
  write(key, saved)
}
const state = (async () => {
  const saved = read<DemoUser[]>('users', [])
  if (saved.length) return saved
  const seeded = await Promise.all([adminFixture, ...fixture].map(([fullName, displayName, username], i) =>
    makeUser({ fullName, username, email: `${username}@example.test`, password: pass }, displayName,
      i === 0 ? 'admin' : 'specialist', ago(i < 4 ? 1 + i : 35 + i))))
  seeded[7].status = 'blocked'
  write('users', seeded)
  return seeded
})()
const requests = state.then(users => {
  const seeds = fixture.map(([,,username]) => users.find(user => user.username === username)!)
  const daily = [12, 22, 16, 29, 24, 35, 18, 15, 10]
  const kinds = ['consultation', 'materials', 'planning'] as const
  return Array.from({ length: 45 }, (_, offset) =>
    Array.from({ length: daily[offset % daily.length] }, (_, index): RequestRecord => {
      const group = (index + 3 * offset) % 20
      const specialist = group < 6 ? seeds[0] : group < 11 ? seeds[1] : group < 15 ? seeds[2] : seeds[3 + (index + offset) % 7]
      return {
        id: `00000000-0000-4000-8000-${day(ago(offset)).replaceAll('-', '')}${String(index).padStart(4, '0')}`, userId: specialist.id, kind: kinds[index % 3],
        status: index % 4 === 0 ? 'open' : 'closed',
        createdAt: offset === 0 ? new Date(Math.max(Date.parse(`${day(new Date())}T00:00:00+05:00`), Date.now() - index * 60000)).toISOString() : ago(offset, 10 + index % 9),
      }
    })).flat().sort((a, b) => b.createdAt.localeCompare(a.createdAt))
})
const sessionUser = ({ id, fullName, username, role }: DemoUser): SessionUser => ({ id, fullName, username, role })
const paginate = <T,>(items: T[], query?: ApiRequest['query']): Page<T> => {
  const page = Math.max(1, Number(query?.page) || 1)
  const limit = Math.min(100, Math.max(1, Number(query?.limit) || 20))
  return { items: items.slice((page - 1) * limit, page * limit), total: items.length, page, limit }
}
const current = (users: DemoUser[]) => {
  const session = read<{ id: string; expires: number } | null>('session', null)
  const user = session && session.expires > Date.now() && users.find(item => item.id === session.id)
  if (!user || user.status === 'blocked') throw new ApiError(401, 'UNAUTHENTICATED')
  return user
}

export async function mockRequest(request: ApiRequest) {
  const { path, method = 'GET', body, query, signal } = request
  await new Promise(resolve => setTimeout(resolve, 160))
  signal?.throwIfAborted()
  const users = await state
  signal?.throwIfAborted()
  if (path === '/api/auth/me') return sessionUser(current(users))
  if (path === '/api/auth/logout') { write('session', null); return }
  if (path === '/api/auth/login') {
    const { identifier, password } = body as LoginInput
    const login = identifier.trim().toLowerCase()
    const user = users.find(item => item.username === login || item.email === login)
    if (!user || await hash(user.salt, password) !== user.verifier) throw new ApiError(401, 'INVALID_CREDENTIALS')
    if (user.status === 'blocked') throw new ApiError(403, 'ACCOUNT_BLOCKED')
    write('session', { id: user.id, expires: Date.now() + 3600000 })
    if (user.role === 'specialist') addActivity(user.id, 'login', 1)
    return sessionUser(user)
  }
  if (path === '/api/auth/register') {
    const input = cleanRegistration(body as RegisterInput)
    const fields = Object.fromEntries(Object.entries(registrationErrors(input)).filter(([, value]) => value))
    if (Object.keys(fields).length) throw new ApiError(422, 'VALIDATION_FAILED', fields)
    const [surname, firstName] = input.fullName.split(' ')
    const user = await makeUser(input, `${firstName} ${surname}`, 'specialist', new Date().toISOString())
    if (users.some(item => item.email === input.email)) fields.email = 'emailTaken'
    if (users.some(item => item.username === input.username)) fields.username = 'usernameTaken'
    if (Object.keys(fields).length) throw new ApiError(409, 'CONFLICT', fields)
    users.push(user)
    write('users', users)
    return sessionUser(user)
  }

  const member = current(users)
  if (path.startsWith('/api/specialist/') && member.role !== 'specialist') throw new ApiError(403, 'FORBIDDEN')
  if (path.startsWith('/api/admin/') && member.role !== 'admin') throw new ApiError(403, 'FORBIDDEN')
  if (path === '/api/specialist/activity') {
    if (method === 'POST') {
      const { kind, target } = body as { kind: 'visit' | 'material'; target: string }
      addActivity(member.id, `${kind}:${target}`, kind === 'material' ? 2 : 1)
      return
    }
    const saved = read<DemoActivity>(`activity:${member.id}`, {})
    const days = datesFor('week').map(date => {
      const values = Object.values(saved[date] ?? {})
      return { date, actions: values.length, points: values.reduce((sum, value) => sum + value, 0) }
    })
    return { days, actions: days.reduce((sum, item) => sum + item.actions, 0),
      score: days.reduce((sum, item) => sum + item.points, 0), activeDays: days.filter(item => item.actions > 0).length }
  }
  const seeded = await requests
  const replies = read<Record<string, NonNullable<RequestRecord['reply']>>>('requestReplies', {})
  const all = [...addedRequests(), ...seeded]
    .map((item): RequestRecord => replies[item.id] ? { ...item, status: 'closed', reply: replies[item.id] } : item)
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
  signal?.throwIfAborted()
  if (path.startsWith('/api/specialist/')) return workspaceMock(request, member, name => {
    member.fullName = name
    const parts = name.split(/\s+/)
    member.displayName = [parts[0], parts.length > 1 ? parts.at(-1) : ''].filter(Boolean).join(' ')
    write('users', users)
  }, all, id => addActivity(member.id, `work:development:${id}`, 5))
  if (member.role !== 'admin') throw new ApiError(403, 'FORBIDDEN')
  const specialists = users.filter(user => user.role === 'specialist')
  const today = day(new Date())
  const dates = datesFor(query?.period)
  const windowRequests = all.filter(item => dates.includes(day(item.createdAt)))
  const detail = (user: DemoUser): SpecialistDetail => {
    const history = all.filter(item => item.userId === user.id)
    const { id, username, displayName, fullName, email, status, registeredAt, role } = user
    const { phone, city, hasPhoto } = workspaceProfile(user)
    return { id, username, displayName, fullName, email, status, registeredAt, role, phone, city, hasPhoto: !!hasPhoto,
      requestCount: history.length, lastActiveAt: history[0]?.createdAt ?? null,
      todayRequestCount: history.filter(item => day(item.createdAt) === today).length }
  }
  if (path === '/api/admin/statistics') return {
    totalSpecialists: specialists.length,
    newRegistrations: specialists.filter(user => dates.includes(day(user.registeredAt))).length,
    totalRequests: all.length,
    todayRequests: all.filter(item => day(item.createdAt) === today).length,
    points: dates.map(date => ({ date, count: windowRequests.filter(item => day(item.createdAt) === date).length })),
  }
  if (path === '/api/admin/statistics/top-users') return specialists.map(({ id, displayName }) =>
    ({ id, displayName, requestCount: windowRequests.filter(item => item.userId === id).length }))
    .filter(item => item.requestCount > 0).sort((a, b) => b.requestCount - a.requestCount || a.id.localeCompare(b.id)).slice(0, 3)
  if (path === '/api/admin/requests') return paginate(all, query)
  const replyPath = /^\/api\/admin\/requests\/([^/]+)\/reply$/.exec(path)
  if (method === 'PUT' && replyPath) {
    const item = all.find(record => record.id === decodeURIComponent(replyPath[1]))
    if (!item) throw new ApiError(404, 'NOT_FOUND')
    const message = (body as { message?: string } | undefined)?.message?.trim()
    if (!message || message.length > 2000) throw new ApiError(422, 'VALIDATION_FAILED')
    if (item.reply?.message === message) return item
    if (item.status === 'closed') throw new ApiError(409, 'REQUEST_ALREADY_CLOSED')
    const reply = { message, createdAt: new Date().toISOString() }
    write('requestReplies', { ...replies, [item.id]: reply })
    return { ...item, status: 'closed', reply }
  }
  if (path === '/api/admin/users') {
    const search = String(query?.q ?? '').trim().toLowerCase()
    const matches = users.map(detail).filter(user => [user.fullName, user.username, user.email].some(value => value.toLowerCase().includes(search)))
    matches.sort((a, b) => query?.sort === 'name' ? a.displayName.localeCompare(b.displayName, 'kk') :
      query?.sort === 'activity' ? b.requestCount - a.requestCount : b.registeredAt.localeCompare(a.registeredAt))
    return paginate(matches.map(({ id, fullName, displayName, username, status, requestCount, registeredAt, hasPhoto }) =>
      ({ id, fullName, displayName, username, status, requestCount, registeredAt, hasPhoto })), query)
  }
  const [, , , , id, action, category, workId, download] = path.split('/')
  const user = users.find(item => item.id === decodeURIComponent(id ?? ''))
  if (!user) throw new ApiError(404, 'NOT_FOUND')
  if (action === 'requests') return paginate(all.filter(item => item.userId === user.id), query)
  if (action === 'photo' && user.role === 'specialist')
    return workspaceMock({ path: '/api/specialist/profile/photo', signal }, user, () => {}, all, () => {})
  if (action === 'work') {
    if (user.role === 'specialist' && download === 'download' && category === 'development' && workId)
      return workspaceMock({ path: `/api/specialist/development/${workId}/file` }, user, () => {}, all, () => {})
    if (download) throw new ApiError(404, 'NOT_FOUND')
    const kind = query?.kind
    const rows = user.role === 'specialist' && (kind === 'plans' || kind === 'development')
      ? await workspaceMock({ path: `/api/specialist/${kind}` }, user, () => {}, all, () => {})
      : []
    return paginate<unknown>(Array.isArray(rows) ? rows : [], query)
  }
  if (action === 'status' && method === 'PATCH') {
    if (user.role !== 'specialist') throw new ApiError(404, 'NOT_FOUND')
    const { status } = body as Pick<DemoUser, 'status'>
    if (status !== 'active' && status !== 'blocked') throw new ApiError(422, 'VALIDATION_FAILED')
    user.status = status
    write('users', users)
  }
  return detail(user)
}
