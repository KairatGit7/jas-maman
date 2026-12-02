import { useCallback, useState } from 'react'
import { useSearchParams } from 'react-router'
import { Dialog } from '../../components/Dialog'
import { SubmissionStatus } from '../../components/SubmissionStatus'
import { useResource } from '../../hooks/useResource'
import { useText, type Message } from '../../i18n/preferences'
import { reviewService, type Decision, type Submission, type WorkKind, type WorkStatus } from '../../services/reviews'
import { Pagination } from '../admin/Directory'
import { downloadBlob } from '../specialist/files'
import { ActionFeedback, ResourceFeedback, useWorkspaceAction } from '../specialist/shared'

const statuses = ['submitted', 'approved', 'rejected'] as const

function WorkList({ items, admin = false, decide, empty = 'noUserWork' }: {
  items: Submission[]; admin?: boolean; decide?: (item: Submission) => void; empty?: Message
}) {
  const { t, date } = useText()
  const action = useWorkspaceAction()
  if (!items.length) return <p className="empty">{t(empty)}</p>
  return <>
    <ActionFeedback action={action} />
    <ul className="admin-work-list">{items.map(item => <li key={item.id}>
      <strong>{item.title}</strong>
      <p className="submission-summary">{admin && `${item.ownerName} · `}{t(item.kind)} <SubmissionStatus status={item.status} /></p>
      <time dateTime={item.createdAt}>{date(item.createdAt, true)}</time>
      {item.kind === 'lesson' ? <p>{date(item.detail.date)} · {item.detail.courseGroup}</p> :
        <><p>{t(item.detail.kind)}{item.detail.date && ` · ${date(item.detail.date)}`}</p>
          {item.detail.description && <p className="work-text">{item.detail.description}</p>}</>}
      {item.comment && <p className="work-text"><strong>{t('reviewComment')}</strong> · {item.comment}</p>}
      <div className="action-row work-file">
        {item.fileName && <button type="button" className="button secondary" disabled={action.busy}
          onClick={() => void action.act(async () => downloadBlob(await reviewService.file(item.id, admin), item.fileName!))}>
          {t('downloadWorkFile', { name: item.fileName })}
        </button>}
        {decide && item.status === 'submitted' && <button type="button" className="button primary" onClick={() => decide(item)}>
          {t('reviewWork')}
        </button>}
      </div>
    </li>)}</ul>
  </>
}

export function SubmissionHistory({ kind }: { kind: WorkKind }) {
  const { t } = useText()
  const [page, setPage] = useState(1)
  const load = useCallback((signal: AbortSignal) => reviewService.myWork(kind, page, signal), [kind, page])
  const result = useResource(load)
  return <section className="panel workspace-panel">
    <h2>{t('mySubmissions')}</h2>
    <ResourceFeedback resource={result} />
    {result.data && <><WorkList items={result.data.items} />
      <Pagination page={page} total={result.data.total} limit={result.data.limit} change={setPage} /></>}
  </section>
}

export function AdminUserSubmissions({ owner }: { owner: string }) {
  const { t } = useText()
  const [page, setPage] = useState(1)
  const [selected, setSelected] = useState<Submission>()
  const load = useCallback((signal: AbortSignal) => reviewService.queue(page, owner, '', signal), [page, owner])
  const result = useResource(load)
  return <section className="specialist-work-card">
    <h4>{t('mySubmissions')}</h4>
    <ResourceFeedback resource={result} />
    {result.data && <><WorkList items={result.data.items} admin decide={setSelected} />
      <Pagination page={page} total={result.data.total} limit={result.data.limit} change={setPage} /></>}
    {selected && <ReviewDialog item={selected} close={() => setSelected(undefined)} refresh={result.refresh} />}
  </section>
}

export function AdminReviews() {
  const { t } = useText()
  const [params] = useSearchParams()
  const owner = params.get('owner') ?? ''
  const [page, setPage] = useState(1)
  const [status, setStatus] = useState<WorkStatus | ''>('')
  const [selected, setSelected] = useState<Submission>()
  const load = useCallback((signal: AbortSignal) => reviewService.queue(page, owner, status, signal, 'lesson'), [page, owner, status])
  const result = useResource(load)
  return <section className="overview">
    <div className="overview-head"><h1>{t('workReviews')}</h1></div>
    <div className="panel chart-panel admin-work">
      <label>{t('reviewStatus')} <select value={status}
        onChange={event => { setStatus(event.target.value as WorkStatus | ''); setPage(1) }}>
        <option value="">{t('allReviewStatuses')}</option>
        {statuses.map(value => <option value={value} key={value}>{t(`submission_${value}`)}</option>)}
      </select></label>
      <ResourceFeedback resource={result} />
      {result.data && <><WorkList items={result.data.items} admin decide={setSelected} empty="noLessonSubmissions" />
        <Pagination page={page} total={result.data.total} limit={result.data.limit} change={setPage} /></>}
    </div>
    {selected && <ReviewDialog item={selected} close={() => setSelected(undefined)} refresh={result.refresh} />}
  </section>
}

function ReviewDialog({ item, close, refresh }: { item: Submission; close: () => void; refresh: () => void }) {
  const { t } = useText()
  const action = useWorkspaceAction()
  const [comment, setComment] = useState('')
  function decide(decision: Decision) {
    if (decision === 'rejected' && !comment.trim()) { action.setProblem('reviewCommentRequired'); return }
    void action.act(() => reviewService.decide(item.id, decision, comment.trim())).then(result => {
      if (result) { close(); refresh() }
    })
  }
  return <Dialog title={t('reviewWork')} close={() => { if (!action.busy) close() }}>
    <div className="stack-sm">
      <strong>{item.title}</strong>
      <label className="review-comment">{t('reviewComment')}<textarea rows={4} value={comment} maxLength={500}
        disabled={action.busy} onChange={event => setComment(event.target.value)} /></label>
      <ActionFeedback action={action} />
      <div className="action-row">
        <button type="button" className="button primary" disabled={action.busy} onClick={() => decide('approved')}>{t('approveWork')}</button>
        <button type="button" className="button danger-outline" disabled={action.busy} onClick={() => decide('rejected')}>{t('rejectWork')}</button>
      </div>
    </div>
  </Dialog>
}
