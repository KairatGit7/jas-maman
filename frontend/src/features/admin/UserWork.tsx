import { useCallback, useId, useState } from 'react'
import { Award, ClipboardList } from 'lucide-react'
import { SubmissionStatus } from '../../components/SubmissionStatus'
import { useResource } from '../../hooks/useResource'
import { useText, type Message } from '../../i18n/preferences'
import { adminService, type WorkItems } from '../../services/admin'
import type { SubmittedWork } from '../../types/api'
import type { LessonPlan } from '../../types/workspace'
import { downloadBlob } from '../specialist/files'
import { contentFields, identityFields, stageColumns } from '../specialist/lesson-format'
import { ActionFeedback, ResourceFeedback, useWorkspaceAction } from '../specialist/shared'
import { Pagination } from './Directory'

type WorkKind = keyof WorkItems

export function UserWork({ id }: { id: string }) {
  const { t } = useText()
  const [applicationsOpen, setApplicationsOpen] = useState(false)
  const heading = useId()
  return <section className="admin-work specialist-work" aria-labelledby={heading}>
    <h3 id={heading}>{t('userWork')}</h3>
    <section className="specialist-work-card" aria-labelledby={heading + '-achievements'}>
      <h4 id={heading + '-achievements'}><Award aria-hidden="true" />{t('professionalAchievements')}</h4>
      <WorkPage id={id} kind="development" />
    </section>
    <section className="specialist-work-card" aria-labelledby={heading + '-lessons'}>
      <h4 id={heading + '-lessons'}><ClipboardList aria-hidden="true" />{t('lesson')}</h4>
      <div className="specialist-work-group"><h5>{t('userLessonDrafts')}</h5><WorkPage id={id} kind="plans" /></div>
      <div className="specialist-work-group"><h5>{t('createdPdfs')}</h5><WorkPage id={id} kind="pdfs" /></div>
    </section>
    <details className="specialist-disclosure" onToggle={event => setApplicationsOpen(event.currentTarget.open)}>
      <summary>{t('submittedWork')}</summary>
      {applicationsOpen && <WorkPage id={id} kind="applications" />}
    </details>
  </section>
}

function WorkPage({ id, kind }: { id: string; kind: WorkKind }) {
  const { t } = useText()
  const [page, setPage] = useState(1)
  const load = useCallback((signal: AbortSignal) => adminService.work(id, kind, page, signal), [id, kind, page])
  const result = useResource(load)
  return <>
    <ResourceFeedback resource={result} />
    {result.data && (result.data.items.length ? <>
      <ul className="admin-work-list">{result.data.items.map(item => <li key={item.id}><WorkRow owner={id} item={item} /></li>)}</ul>
      <Pagination page={page} total={result.data.total} limit={result.data.limit} change={setPage} />
    </> : <p className="empty">{t('noUserWork')}</p>)}
  </>
}

function WorkRow({ owner, item }: { owner: string; item: WorkItems[WorkKind] }) {
  const { t, date } = useText()
  if ('fields' in item) return <details>
    <summary>{item.fields.topic} <time dateTime={item.updatedAt}>{date(item.updatedAt, true)}</time></summary>
    <PlanContent plan={item} />
  </details>
  if ('statement' in item) return <SubmittedWorkRow item={item} />
  if ('attachment' in item) {
    const file = item.attachment
    return <details>
      <summary>{item.title}<span className="work-row-meta">
        {t(item.kind)} · <time dateTime={item.date || item.updatedAt}>{date(item.date || item.updatedAt)}</time>
        {file && ` · ${file.name}`}
      </span></summary>
      {item.description && <p className="work-text">{item.description}</p>}
      {file && <FileButton name={file.name} load={() => adminService.workFile(owner, 'development', item.id)} />}
    </details>
  }
  return <>
    <strong>{item.title}</strong>
    <p className="muted">{t(item.kind === 'lesson' ? 'lesson' : 'lessonStartPdf')} · {date(item.createdAt, true)}</p>
    <FileButton name={`${item.title.slice(0, 150)}.pdf`} load={() => adminService.workFile(owner, 'pdfs', item.id)} />
  </>
}

function PlanContent({ plan }: { plan: LessonPlan }) {
  const { t, date } = useText()
  const { fields, stages } = plan
  const values: [Message, string | number | undefined | null][] = [
    ['organization', fields.organization], ['teacherName', fields.teacherName],
    ['lessonAttendance', fields.attendance], ['lessonDate', fields.date ? date(fields.date) : ''],
    ['lessonCourseGroup', fields.courseGroup || [fields.course, fields.group].filter(Boolean).join(', ')],
    ...identityFields.map(([key, label]): [Message, string] => [label, fields[key]]),
    ...contentFields.map(([key, label]): [Message, string] => [label, fields[key]]),
    ['skills', fields.skills], ['reflection', fields.reflection], ['homework', fields.homework],
  ]
  return <>
    <WorkValues values={values} />
    {stages?.length > 0 && <ol aria-label={t('progressStages')}>{stages.map((stage, index) => <li key={index}>
      <WorkValues values={[...stageColumns.map(([key, label]): [Message, string | undefined] => [label, stage[key]]),
        ['minutes', stage.minutes], ['lessonResources', stage.resources]]} />
    </li>)}</ol>}
  </>
}

function WorkValues({ values }: { values: [Message, string | number | undefined | null][] }) {
  const { t } = useText()
  return <dl className="work-values">{values.filter(([, value]) => value).map(([key, value]) =>
    <div key={key}><dt>{t(key)}</dt><dd className="work-text">{value}</dd></div>)}</dl>
}

function SubmittedWorkRow({ item }: { item: SubmittedWork }) {
  const { date } = useText()
  const [open, setOpen] = useState(false)
  return <details onToggle={event => setOpen(event.currentTarget.open)}>
    <summary>{item.title} <time dateTime={item.createdAt}>{date(item.createdAt, true)}</time></summary>
    <p><SubmissionStatus status={item.status} /></p>
    <p className="work-text">{item.statement}</p>
    {item.decisionNote && <p className="work-text">{item.decisionNote}</p>}
    {open && <SubmittedFiles id={item.id} />}
  </details>
}

function SubmittedFiles({ id }: { id: number }) {
  const load = useCallback((signal: AbortSignal) => adminService.submittedFiles(id, signal), [id])
  const result = useResource(load)
  return <>
    <ResourceFeedback resource={result} />
    {result.data?.map(file => <FileButton key={file.id} name={file.original_name} load={() => adminService.submittedFile(file.id)} />)}
  </>
}

function FileButton({ name, load }: { name: string; load: () => Promise<Blob> }) {
  const { t } = useText()
  const action = useWorkspaceAction()
  return <div className="work-file">
    <button className="button secondary" type="button" disabled={action.busy}
      onClick={() => void action.act(async () => downloadBlob(await load(), name))}>
      {t('downloadWorkFile', { name })}
    </button>
    <ActionFeedback action={action} />
  </div>
}
