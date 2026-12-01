import { FileText, Plus, Save } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { useSearchParams } from 'react-router'
import { useResource } from '../../hooks/useResource'
import { useText } from '../../i18n/preferences'
import { workspaceService } from '../../services/workspace'
import type { LessonDraft, LessonFields, LessonPlan } from '../../types/workspace'
import { useSession } from '../auth/session'
import { officialLink, regulatoryDocuments } from './catalog'
import { formatLessonDate, LessonDateField, parseLessonDate } from './LessonDateField'
import { contentFields, identityFields, newLesson, patchPanelExample } from './lesson-format'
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
  const { user } = useSession()
  const [params, setParams] = useSearchParams()
  const planParameter = params.get('plan')
  const plans = useResource(workspaceService.plans)
  const files = useTeacherPdfs()
  const [draft, setDraft] = useState(newLesson)
  const [dirty, setDirty] = useState(false)
  const loaded = useRef<string | null>(null)
  const action = useWorkspaceAction()
  const source = officialLink(regulatoryDocuments[0].source[lang])

  useEffect(() => {
    const plan = plans.data?.find(item => item.id === planParameter)
    if (plan && loaded.current !== plan.id) {
      loaded.current = plan.id
      setDraft(editableDraft(plan))
      setDirty(false)
    }
  }, [planParameter, plans.data])

  function edit(next: LessonDraft) {
    setDraft(next)
    setDirty(true)
  }

  function change(key: keyof LessonFields, value: string) {
    edit({ ...draft, fields: { ...draft.fields, [key]: value } })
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
    if (!draft.fields.topic.trim()) { action.setProblem('planTitleRequired'); return }
    const date = parseLessonDate(draft.fields.date)
    if (date === null) { action.setProblem('invalidLessonDate'); return }
    const snapshot = { ...draft, fields: { ...draft.fields, date } }
    const result = await action.act(() => workspaceService.savePlan(snapshot, loaded.current ?? undefined), 'planSaved')
    if (result) {
      loaded.current = result.value.id
      setParams({ section: 'lesson', plan: result.value.id }, { replace: true })
      setDirty(false)
      plans.refresh()
    }
  }

  async function createPdf() {
    const date = parseLessonDate(draft.fields.date)
    if (date === null) { action.setProblem('invalidLessonDate'); return }
    const required = ['date', 'courseGroup', ...identityFields.map(([key]) => key),
      ...contentFields.filter(([, , required]) => required).map(([key]) => key)] as const
    if (required.some(key => !draft.fields[key].trim())) {
      action.setProblem('pdfRequired')
      return
    }
    const snapshot = { ...draft, fields: { ...draft.fields, date }, stages: [] }
    const result = await action.act(() => workspaceService.createLessonPdf(snapshot, lang), 'pdfCreated')
    if (result) files.refresh()
  }

  return <div className="workspace-stack">
    <PageHeading title="lesson" action={<div className="action-row">
      <button className="button secondary" type="button" disabled={action.busy}
        onClick={() => choose(undefined, patchPanelExample())}><FileText />{t('lessonExample')}</button>
      <button className="button secondary" type="button" disabled={action.busy}
        onClick={() => choose()}><Plus />{t('newPlan')}</button>
    </div>} />
    <div className="workspace-columns lesson-columns">
      <form className="workspace-form teacher-document-form" noValidate onSubmit={event => {
        event.preventDefault()
        void createPdf()
      }}>
        <fieldset className="workspace-stack lesson-fields" disabled={action.busy}>
          <section className="panel workspace-panel workspace-form">
            <div className="workspace-section-heading"><h2>{t('planBase')}</h2>
              {source && <a href={source} className="text-link" rel="noreferrer" target="_blank">{t('officialTemplate')}</a>}</div>
            <div className="form-grid">
              <LessonDateField value={draft.fields.date} onChange={value => change('date', value)} />
              <label>{t('teacherName')}<input maxLength={160} placeholder={user?.fullName ?? ''}
                value={draft.fields.teacherName} onChange={event => change('teacherName', event.target.value)} /></label>
              <label className="wide-field">{t('lessonCourseGroup')}<input maxLength={322} required
                value={draft.fields.courseGroup} onChange={event => change('courseGroup', event.target.value)} /></label>
              <label className="wide-field">{t('lessonAttendance')}<input maxLength={160} value={draft.fields.attendance}
                onChange={event => change('attendance', event.target.value)} /></label>
              {identityFields.map(([key, label]) => <label className="wide-field" key={key}>
                {t(label)}<input maxLength={160} required
                  value={draft.fields[key]} onChange={event => change(key, event.target.value)} /></label>)}
              {contentFields.map(([key, label, required]) => <label className="wide-field" key={key}>{t(label)}
                <textarea rows={Math.max(2, Math.min(8, draft.fields[key].split('\n').length))} maxLength={4000}
                  required={required} value={draft.fields[key]} onChange={event => change(key, event.target.value)} /></label>)}
            </div>
          </section>
          <div className="action-row">
            <button type="submit" className="button primary" disabled={!user}><FileText />{t(action.busy ? 'creatingPdf' : 'createPdf')}</button>
            <button type="button" className="button secondary" onClick={() => void saveDraft()}><Save />{t('saveDraft')}</button>
          </div>
          <ActionFeedback action={action} />
        </fieldset>
      </form>
      <div className="workspace-stack">
        <TeacherPdfList files={files} />
        <section className="panel workspace-panel workspace-form">
          <div className="workspace-section-heading"><h2>{t('lessonDrafts')}</h2></div>
          <ResourceFeedback resource={plans} />
          {plans.data?.length ? <label>{t('openLessonDraft')}<select aria-label={t('openLessonDraft')} value={planParameter ?? ''}
            disabled={action.busy} onChange={event => {
              const plan = plans.data?.find(item => item.id === event.target.value)
              if (plan) choose(plan)
            }}>
            <option value="" disabled>{t('openLessonDraft')}</option>
            {plans.data.map(plan => <option key={plan.id} value={plan.id}>{plan.fields.topic}</option>)}
          </select></label> : plans.data && <p className="empty">{t('plansEmpty')}</p>}
        </section>
      </div>
    </div>
  </div>
}
