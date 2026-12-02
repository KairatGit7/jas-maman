import { ArrowDownUp, ChevronLeft, ChevronRight, Search, UsersRound } from 'lucide-react'
import { useCallback, useEffect, useState } from 'react'
import { Loading, Retry } from '../../components/Feedback'
import { ProfilePhoto } from '../../components/ProfilePhoto'
import { useResource } from '../../hooks/useResource'
import { errorMessage, useText } from '../../i18n/preferences'
import { adminService } from '../../services/admin'
import type { AccountStatus, Sort, Specialist } from '../../types/api'
import { UserDetail } from './UserDetail'

export function Avatar({ name }: { name: string }) {
  const [first, ...rest] = name.trim().split(/\s+/)
  const initials = [first?.[0], rest.at(-1)?.[0]].join('').toLocaleUpperCase('kk-KZ')
  const palette = (first?.codePointAt(0) ?? 0) % 4
  return <span className={`avatar avatar-${palette}`} aria-hidden="true">{initials}</span>
}
export function UserStatus({ status }: { status: AccountStatus }) {
  const { t } = useText()
  return <span className={`user-status ${status}`}><span aria-hidden="true" />{t(status)}</span>
}
export function Pagination({ page, total, limit, change }: {
  page: number; total: number; limit: number; change: (page: number) => void
}) {
  const { t } = useText()
  const pages = Math.ceil(total / limit)
  if (pages < 2) return null
  return <div className="pagination">
    <button className="icon-button" type="button" aria-label={t('previous')} disabled={page <= 1} onClick={() => change(page - 1)}><ChevronLeft /></button>
    <span>{t('pageLabel', { page, total: pages })}</span>
    <button className="icon-button" type="button" aria-label={t('next')} disabled={page >= pages} onClick={() => change(page + 1)}><ChevronRight /></button>
  </div>
}
function UserRow({ user, open }: { user: Specialist; open: () => void }) {
  const { t, number } = useText()
  const loadPhoto = useCallback((signal: AbortSignal) => adminService.photo(user.id, signal), [user.id])
  return <li><button className="user-row" type="button" onClick={open}>
    {user.hasPhoto ? <ProfilePhoto hasPhoto profileName={user.displayName} load={loadPhoto} decorative /> :
      <Avatar name={user.displayName} />}
    <span className="user-data"><strong>{user.displayName}</strong><span className="user-handle">@{user.username}</span><UserStatus status={user.status} /></span>
    <span className="user-count" title={t('requestCount', { count: number(user.requestCount) })}>
      <span className="sr-only">{t('requestCount', { count: number(user.requestCount) })}</span>
      <span aria-hidden="true">{number(user.requestCount)}</span>
    </span>
  </button></li>
}

export function Directory({ fullPage = false }: { fullPage?: boolean }) {
  const { t, number } = useText()
  const [q, setQuery] = useState('')
  const [sort, setSort] = useState<Sort>('recent')
  const [page, setPage] = useState(1)
  const [id, setId] = useState<string>()
  const [patch, setPatch] = useState<Specialist>()
  const [registered, setRegistered] = useState<number>()
  const load = useCallback((signal: AbortSignal) => adminService.users(q.trim(), sort, page, signal), [q, sort, page])
  const result = useResource(load)
  const data = result.data
  const count = q.trim() ? registered : data?.total ?? registered
  useEffect(() => {
    if (!q.trim() && data && !result.loading) setRegistered(data.total)
  }, [data, q, result.loading])
  const Container = fullPage ? 'section' : 'aside'
  return <Container className={fullPage ? 'directory directory-page panel' : 'directory'} aria-labelledby="directory-label">
    <div className="directory-head">
      <div className="directory-title"><UsersRound aria-hidden="true" /><h2 id="directory-label">{t('directory')}</h2></div>
      {count !== undefined && <p>{t('registeredCount', { count: number(count) })}</p>}
      <div className="search-wrap"><Search aria-hidden="true" />
        <input type="search" aria-label={t('search')} placeholder={t('search')} value={q} maxLength={120}
          onChange={event => { setPatch(undefined); setQuery(event.target.value); setPage(1) }} />
      </div>
      <div className="sort-row"><ArrowDownUp aria-hidden="true" />
        <select value={sort} aria-label={t('sort')} onChange={event => { setPatch(undefined); setSort(event.target.value as Sort); setPage(1) }}>
          <option value="recent">{t('recent')}</option><option value="name">{t('name')}</option><option value="activity">{t('activity')}</option>
        </select>
        {q.trim() && data && <span>{t('foundCount', { count: number(data.total) })}</span>}
      </div>
    </div>
    <div className="directory-scroll">
      {result.loading && <Loading />}
      {result.error ? <Retry message={t(errorMessage(result.error))} retry={result.refresh} /> : null}
      {data && (data.items.length ? <ul>{data.items.map(user =>
        <UserRow key={user.id} user={patch?.id === user.id ? patch : user} open={() => setId(user.id)} />)}</ul> :
        <p className="empty">{t('noUsers')}</p>)}
    </div>
    {data && <Pagination page={page} total={data.total} limit={data.limit} change={value => { setPatch(undefined); setPage(value) }} />}
    {id && <UserDetail key={id} id={id} close={() => setId(undefined)} changed={setPatch} />}
  </Container>
}
