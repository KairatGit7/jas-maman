import { useRef, useState, type ReactNode } from 'react'
import { Loading, Notice, Retry } from '../../components/Feedback'
import { ApiError } from '../../api/errors'
import { errorMessage, useText, type Message } from '../../i18n/preferences'

export function PageHeading({ title, detail, action }: { title: Message; detail?: Message; action?: ReactNode }) {
  const { t } = useText()
  return <header className="workspace-heading">
    <div><h1>{t(title)}</h1>{detail && <p>{t(detail)}</p>}</div>
    {action}
  </header>
}

export function SectionTabs<T extends string>({ items, active, onChange, label }: {
  items: { value: T; label: Message }[]; active: T; onChange: (value: T) => void; label: Message
}) {
  const { t } = useText()
  return <div className="workspace-tabs" role="group" aria-label={t(label)}>
    {items.map(item => <button type="button" key={item.value} aria-pressed={item.value === active}
      onClick={() => onChange(item.value)}>{t(item.label)}</button>)}
  </div>
}

export function workspaceError(error: unknown): Message {
  return error instanceof ApiError && error.code === 'FEATURE_NOT_READY' ? 'featureUnavailable' : errorMessage(error)
}

export function ResourceFeedback({ resource }: { resource: { loading: boolean; error?: unknown; refresh: () => void } }) {
  const { t } = useText()
  if (resource.loading) return <Loading />
  if (resource.error) return <Retry message={t(workspaceError(resource.error))} retry={resource.refresh} />
  return null
}

export function useWorkspaceAction() {
  const lock = useRef(false)
  const [busy, setBusy] = useState(false)
  const [problem, setProblem] = useState<Message>()
  const [success, setSuccess] = useState<Message>()
  async function act<T>(action: () => Promise<T>, done?: Message): Promise<{ value: T } | undefined> {
    if (lock.current) return
    lock.current = true
    setBusy(true)
    setProblem(undefined)
    setSuccess(undefined)
    try {
      const value = await action()
      setSuccess(done)
      return { value }
    } catch (error) { setProblem(workspaceError(error)); return undefined }
    finally { lock.current = false; setBusy(false) }
  }
  const clear = () => { setProblem(undefined); setSuccess(undefined) }
  return { busy, problem, success, setProblem, act, clear }
}

export function ActionFeedback({ action }: { action: { problem?: Message; success?: Message } }) {
  const { t } = useText()
  return action.problem ? <Notice>{t(action.problem)}</Notice> :
    action.success ? <Notice tone="success">{t(action.success)}</Notice> : null
}
