import { FileText, Plus, Save, Upload } from 'lucide-react'
import { useEffect, useRef, useState, type FormEvent } from 'react'
import { useSearchParams } from 'react-router'
import { useResource } from '../../hooks/useResource'
import { useText } from '../../i18n/preferences'
import { reviewService } from '../../services/reviews'
import { workspaceService } from '../../services/workspace'
import type { LessonDraft, LessonFields, LessonPlan } from '../../types/workspace'
import { SubmissionHistory } from '../reviews/Submissions'
import { officialLink, regulatoryDocuments } from './catalog'
import { formatLessonDate, LessonDateField, parseLessonDate } from './LessonDateField'
import { LessonTemplates } from './LessonTemplates'
import { newLesson, patchPanelExample } from './lesson-format'
import { ActionFeedback, PageHeading, ResourceFeedback, useWorkspaceAction } from './shared'
import { TeacherPdfList, useTeacherPdfs } from './TeacherPdfs'

function editableDraft(plan: LessonPlan): LessonDraft {
  const fields = newLesson().fields
  for (const key of Object.keys(fields) as (keyof LessonFields)[]) fields[key] = plan.fields[key] ?? ''
  fields.date = formatLessonDate(fields.date)
  fields.courseGroup ||= [fields.course, fields.group].filter(Boolean).join(', ')
  return { fields, stages: plan.stages, template: plan.template }
}

export function LessonPage() {
  const { t, lang } = useText()
  const [params, setParams] = useSearchParams()
  const planParameter = params.get('plan')
  const plans = useResource(workspaceService.plans)
  const files = useTeacherPdfs()
  const [draft, setDraft] = useState(newLesson)
  const [dirty, setDirty] = useState(false)
  const loaded = useRef<string | null>(null)
  const action = useWorkspaceAction()
  const upload = useWorkspaceAction()
  const [submissionVersion, setSubmissionVersion] = useState(0)
  const source = officialLink(regulatoryDocuments[0].source[lang])

  useEffect(() => {
    const plan = plans.data?.find(item => item.id === planParameter)
    if (plan && loaded.current !== plan.id) {
      loaded.current = plan.id
      setDraft(editableDraft(plan))
      setDirty(false)
    }
  }, [planParameter, plans.data])

  function change(key: 'date' | 'courseGroup', value: string) {
    setDraft(previous => ({ ...previous, fields: { ...previous.fields, [key]: value } }))
    setDirty(true)
  }

  function choose(plan?: LessonPlan, freshDraft = newLesson()) {
    if (dirty && !window.confirm(t('planLocalChanges'))) return
    loaded.current = plan?.id ?? null
    setDraft(plan ? editableDraft(plan) : freshDraft)
    setParams(plan ? { section: 'lesson', plan: plan.id } : { section: 'lesson' }, { replace: true })
    setDirty(false)
    action.clear()
  }

  async function saveDraft() {
    const date = parseLessonDate(draft.fields.date)
    if (date === null) { action.setProblem('invalidLessonDate'); return }
    const courseGroup = draft.fields.courseGroup.trim()
    const existingTopic = draft.fields.topic.trim()
    if (!existingTopic && (!date || !courseGroup)) { action.setProblem('lessonCoverRequired'); return }
    const topic = existingTopic || `${draft.fields.date} · ${[...courseGroup].slice(0, 147).join('')}`
    const snapshot = { ...draft, fields: { ...draft.fields, date, courseGroup, topic } }
    const result = await action.act(() => workspaceService.savePlan(snapshot, loaded.current ?? undefined), 'planSaved')
    if (result) {
      loaded.current = result.value.id
      setDraft(editableDraft(result.value))
      setParams({ section: 'lesson', plan: result.value.id }, { replace: true })
      setDirty(false)
      plans.refresh()
    }
  }

  async function uploadLesson(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const fileInput = event.currentTarget.elements.namedItem('file')
    const date = parseLessonDate(draft.fields.date)
    const courseGroup = draft.fields.courseGroup.trim()
    if (!date || !courseGroup) { upload.setProblem('lessonCoverRequired'); return }
    if (!(fileInput instanceof HTMLInputElement)) return
    const file = fileInput.files?.[0]
    if (!file?.size) { upload.setProblem('required'); return }
    const sent = await upload.act(() => reviewService.submitLesson(date, courseGroup, file), 'workSent')
    if (sent) {
      fileInput.value = ''
      setSubmissionVersion(value => value + 1)
    }
  }

  return <div className="workspace-stack">
    <PageHeading title="lesson" action={<div className="action-row">
      <button className="button secondary" type="button" disabled={action.busy}
        onClick={() => choose(undefined, patchPanelExample())}><FileText />{t('lessonExample')}</button>
      <button className="button secondary" type="button" disabled={action.busy}
        onClick={() => choose()}><Plus />{t('newPlan')}</button>
    </div>} />
    <div className="workspace-columns lesson-columns">
      <form className="workspace-form teacher-document-form" noValidate onSubmit={event => void uploadLesson(event)}>
        <fieldset className="workspace-stack lesson-fields" disabled={action.busy || upload.busy}>
          <section className="panel workspace-panel workspace-form">
            <div className="workspace-section-heading"><h2>{t('planBase')}</h2>
              {source && <a href={source} className="text-link" rel="noreferrer" target="_blank">{t('officialTemplate')}</a>}</div>
            <div className="form-grid">
              <LessonDateField value={draft.fields.date} onChange={value => change('date', value)} />
              <label>{t('lessonCourseGroup')}<input maxLength={322} required
                value={draft.fields.courseGroup} onChange={event => change('courseGroup', event.target.value)} /></label>
            </div>
            <section className="lesson-upload-section" aria-labelledby="lesson-upload-heading">
              <div className="lesson-upload-heading">
                <span className="lesson-upload-icon"><Upload aria-hidden="true" /></span>
                <h2 id="lesson-upload-heading">{t('uploadLesson')}</h2>
              </div>
              <label>{t('uploadLessonFile')}<input name="file" type="file" accept=".pdf,.docx" required /></label>
              <div className="action-row">
                <button type="submit" className="button primary">{t('upload')}</button>
                <button type="button" className="button secondary" onClick={() => void saveDraft()}>
                  <Save />{t('saveDraft')}
                </button>
              </div>
              <ActionFeedback action={upload} />
              <ActionFeedback action={action} />
            </section>
          </section>
          <ResourceFeedback resource={plans} />
          {!!plans.data?.length && <details className="panel workspace-panel saved-lesson-drafts">
            <summary>{t('openLessonDraft')}</summary>
            <ul className="workspace-list">{plans.data.map(plan => <li className="workspace-row" key={plan.id}>
              <button type="button" className="row-title" aria-current={planParameter === plan.id ? 'true' : undefined}
                onClick={() => choose(plan)}>{plan.fields.topic}</button>
            </li>)}</ul>
          </details>}
        </fieldset>
      </form>
      <div className="workspace-stack">
        <SubmissionHistory key={submissionVersion} kind="lesson" />
        <TeacherPdfList files={files} />
        <LessonTemplates />
      </div>
    </div>
  </div>
}
