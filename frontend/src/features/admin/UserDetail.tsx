import { useCallback, useRef, useState } from 'react'
import { ShieldBan, ShieldCheck } from 'lucide-react'
import { Link } from 'react-router'
import { Dialog } from '../../components/Dialog'
import { Loading, Notice, Retry } from '../../components/Feedback'
import { RequestReply } from '../../components/RequestReply'
import { ProfilePhoto } from '../../components/ProfilePhoto'
import { useResource } from '../../hooks/useResource'
import { errorMessage, useText, type Message } from '../../i18n/preferences'
import { adminService } from '../../services/admin'
import type { Page, SpecialistDetail } from '../../types/api'
import type { WorkspaceRequest } from '../../types/workspace'
import { ActionFeedback, useWorkspaceAction } from '../specialist/shared'
import { AdminUserSubmissions } from '../reviews/Submissions'
import { Avatar, Pagination, UserStatus } from './Directory'
import { UserWork } from './UserWork'

export function RequestList({ load }: { load: (page: number, signal: AbortSignal) => Promise<Page<WorkspaceRequest>> }) {
  const { t, date } = useText()
  const [page, setPage] = useState(1)
  const [selected, setSelected] = useState<WorkspaceRequest>()
  const replyAction = useWorkspaceAction()
  const fetchPage = useCallback((signal: AbortSignal) => load(page, signal), [load, page])
  const result = useResource(fetchPage)
  if (result.loading) return <Loading />
  if (result.error) return <Retry message={t(errorMessage(result.error))} retry={result.refresh} />
  if (!result.data?.items.length) return <p className="empty">{t('noHistory')}</p>
  return <>
    {replyAction.success && <ActionFeedback action={replyAction} />}
    <ul className="history-list">{result.data.items.map(item => <li key={item.id}>
      <div><strong>{t(item.kind)}</strong><time dateTime={item.createdAt}>{date(item.createdAt, true)}</time>
        {item.section && <span className="muted">{t(item.section === 'documents' ? 'regulations' : item.section)}</span>}
        {item.message && <p className="request-message">{item.message}</p>}
        {item.reply && <RequestReply reply={item.reply} />}
      </div>
      <div className="request-actions">
        <span className="request-state">{t(item.status)}</span>
        {item.status === 'open' && <button type="button" className="button secondary" onClick={() => {
          replyAction.clear()
          setSelected(item)
        }}>{t('replyToRequest')}</button>}
      </div>
    </li>)}</ul>
    <Pagination page={page} total={result.data.total} limit={result.data.limit} change={setPage} />
    {selected && <Dialog title={t('replyToRequest')} close={() => {
      if (replyAction.busy) return
      setSelected(undefined)
      if (replyAction.problem === 'requestAlreadyClosed') result.refresh()
    }}>
      <form className="request-reply-form stack-sm" onSubmit={event => {
        event.preventDefault()
        const message = String(new FormData(event.currentTarget).get('message') ?? '').trim()
        if (!message) { replyAction.setProblem('required'); return }
        void replyAction.act(() => adminService.replyToRequest(selected.id, message), 'replySent').then(saved => {
          if (saved) {
            setSelected(undefined)
            result.refresh()
          }
        })
      }}>
        {selected.message && <p className="request-message">{selected.message}</p>}
        <label>{t('requestReply')}<textarea name="message" rows={5} maxLength={2000} required
          disabled={replyAction.busy} /></label>
        <ActionFeedback action={replyAction} />
        <button type="submit" className="button primary fit" disabled={replyAction.busy}>
          {t(replyAction.busy ? 'saving' : 'sendReply')}
        </button>
      </form>
    </Dialog>}
  </>
}

export function UserDetail({ id, close, changed }: { id: string; close: () => void; changed: (user: SpecialistDetail) => void }) {
  const { t, date, number } = useText()
  const [pending, setPending] = useState(false)
  const [confirm, setConfirm] = useState(false)
  const [historyOpen, setHistoryOpen] = useState(false)
  const [updated, setUpdated] = useState<SpecialistDetail>()
  const [error, setError] = useState<Message>()
  const lock = useRef(false)
  const load = useCallback((signal: AbortSignal) => adminService.user(id, signal), [id])
  const loadPhoto = useCallback((signal: AbortSignal) => adminService.photo(id, signal), [id])
  const history = useCallback((page: number, signal: AbortSignal) => adminService.history(id, page, signal), [id])
  const result = useResource(load)
  const user = updated ?? result.data
  const blocking = user?.status === 'active'

  async function update() {
    if (!user || lock.current) return
    lock.current = true
    setPending(true)
    setError(undefined)
    try {
      const next = await adminService.setStatus(id, blocking ? 'blocked' : 'active')
      setUpdated(next)
      changed(next)
      setConfirm(false)
    } catch (cause) { setError(errorMessage(cause)) }
    finally { lock.current = false; setPending(false) }
  }
  return <Dialog title={t('detail')} close={() => { if (!lock.current) close() }} drawer className="specialist-drawer">
    {result.loading && <Loading />}
    {result.error ? <Retry message={t(errorMessage(result.error))} retry={result.refresh} /> : null}
    {user && <>
      <div className="profile-title specialist-profile">
        {user.hasPhoto ? <ProfilePhoto hasPhoto profileName={user.fullName} load={loadPhoto} /> :
          <Avatar name={user.displayName} />}
        <div><h3>{user.fullName}</h3>
          <p>@{user.username} · {t(user.role)}</p>
          <p>{user.email}</p>
        </div>
        <UserStatus status={user.status} />
      </div>
      <UserWork id={id} />
      {user.role === 'specialist' && <>
        <AdminUserSubmissions owner={id} />
        <Link className="button secondary fit" to={`/admin/reviews?owner=${encodeURIComponent(id)}`}
          onClick={close}>{t('workReviews')}</Link>
      </>}
      <details className="specialist-disclosure">
        <summary>{t('accountDetails')}</summary>
        <dl className="profile-grid">
          <div><dt>{t('phone')}</dt><dd>{user.phone || t('noDate')}</dd></div>
          <div><dt>{t('city')}</dt><dd>{user.city || t('noDate')}</dd></div>
          <div><dt>{t('registeredAt')}</dt><dd>{date(user.registeredAt, true)}</dd></div>
          <div><dt>{t('lastActive')}</dt><dd>{user.lastActiveAt ? date(user.lastActiveAt, true) : t('noDate')}</dd></div>
          <div><dt>{t('totalRequests')}</dt><dd>{number(user.requestCount)}</dd></div>
          <div><dt>{t('todayRequests')}</dt><dd>{number(user.todayRequestCount)}</dd></div>
        </dl>
        {user.role === 'specialist' && <div className="status-action">
          {updated && !confirm && <Notice tone="success">{t('updated')}</Notice>}
          {error && <Notice>{t(error)}</Notice>}
          {confirm ? <div className="stack-sm">
            <strong>{t(blocking ? 'confirmBlock' : 'confirmUnblock')}</strong>
            <div className="action-row">
              <button type="button" disabled={pending} className={`button ${blocking ? 'danger' : 'primary'}`} onClick={() => void update()}>
                {t(pending ? 'saving' : blocking ? 'block' : 'unblock')}
              </button>
              <button type="button" disabled={pending} className="button secondary"
                onClick={() => { setConfirm(false); setError(undefined) }}>{t('cancel')}</button>
            </div>
          </div> : <button type="button" className={`button secondary ${blocking ? 'danger-outline' : ''}`} onClick={() => setConfirm(true)}>
            {blocking ? <ShieldBan /> : <ShieldCheck />}{t(blocking ? 'block' : 'unblock')}
          </button>}
        </div>}
      </details>
      <details className="specialist-disclosure" onToggle={event => setHistoryOpen(event.currentTarget.open)}>
        <summary>{t('history')}</summary>
        {historyOpen && <RequestList load={history} />}
      </details>
    </>}
  </Dialog>
}
