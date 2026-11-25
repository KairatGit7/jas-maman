import { FileText, Plus, Save, Trash2 } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { useSearchParams } from 'react-router'
import { useResource } from '../../hooks/useResource'
import { useText } from '../../i18n/preferences'
import { workspaceService } from '../../services/workspace'
import type { LessonDraft, LessonFields, LessonPlan, Stage } from '../../types/workspace'
import { useSession } from '../auth/session'
import { officialLink, regulatoryDocuments } from './catalog'
import { formatLessonDate, LessonDateField, parseLessonDate } from './LessonDateField'
import {
  contentFields, identityFields, newLesson, newStage, stageFields, stageMinutesValid, supplementalFields, totalMinutes,
} from './lesson-format'
import { ActionFeedback, PageHeading, ResourceFeedback, useWorkspaceAction } from './shared'
import { TeacherPdfList, useTeacherPdfs } from './TeacherPdfs'

function editableDraft(plan: LessonPlan): LessonDraft {
  const fields = newLesson().fields
  // Ignore obsolete teacher values in demo drafts created by the former editor.
  for (const key of Object.keys(fields) as (keyof LessonFields)[]) fields[key] = plan.fields[key] ?? ''
  fields.date = formatLessonDate(fields.date)
  return { fields, stages: plan.stages, template: plan.template }
}

export function LessonPage() {
  const { t, lang } = useText()
  const { user } = useSession()
  const [params, setParams] = useSearchParams()
  const planParameter = params.get('plan')
  const plans = useResource(workspaceService.plans)
  const files = useTeacherPdfs('lesson')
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

  function updateStage(index: number, update: Partial<Stage>) {
    edit({ ...draft, stages: draft.stages.map((stage, at) => at === index ? { ...stage, ...update } : stage) })
  }

  function choose(plan?: LessonPlan) {
    if (dirty && !window.confirm(t('planLocalChanges'))) return
    loaded.current = plan?.id ?? null
    setDraft(plan ? editableDraft(plan) : newLesson())
    setParams(plan ? { section: 'lesson', plan: plan.id } : { section: 'lesson' }, { replace: true })
    setDirty(false)
    action.clear()
  }

  async function saveDraft() {
    if (!draft.fields.topic.trim()) { action.setProblem('planTitleRequired'); return }
    const date = parseLessonDate(draft.fields.date)
    if (date === null) { action.setProblem('invalidLessonDate'); return }
    if (!stageMinutesValid(draft)) { action.setProblem('invalidDuration'); return }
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
    const required = [...identityFields, ...contentFields]
    if (required.some(([key]) => !draft.fields[key].trim()) || !draft.stages.length ||
        draft.stages.some(stage => !stage.name.trim())) {
      action.setProblem('pdfRequired')
      return
    }
    if (!stageMinutesValid(draft)) { action.setProblem('invalidDuration'); return }
    const snapshot = { ...draft, fields: { ...draft.fields, date } }
    const result = await action.act(() => workspaceService.createLessonPdf(snapshot, lang), 'pdfCreated')
    if (result) files.refresh()
  }

  return <div className="workspace-stack">
    <PageHeading title="lesson" action={<button className="button secondary" type="button" disabled={action.busy}
      onClick={() => choose()}><Plus />{t('newPlan')}</button>} />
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
              <label className="wide-field">{t('teacherName')}<input readOnly value={user?.fullName ?? ''} /></label>
              {identityFields.map(([key, label]) => key === 'date' ?
                <LessonDateField key={key} value={draft.fields.date} onChange={value => change(key, value)} /> :
                <label className={key === 'topic' ? 'wide-field' : undefined} key={key}>
                {t(label)}<input maxLength={160} required
                  value={draft.fields[key]} onChange={event => change(key, event.target.value)} /></label>)}
            </div>
          </section>
          <section className="panel workspace-panel workspace-form">
            <div className="workspace-section-heading"><h2>{t('planContent')}</h2></div>
            {contentFields.map(([key, label]) => <label key={key}>{t(label)}
              <textarea rows={2} maxLength={4000} required value={draft.fields[key]} onChange={event => change(key, event.target.value)} /></label>)}
          </section>
          <section className="panel workspace-panel workspace-form">
            <div className="workspace-section-heading"><h2>{t('progressStages')}</h2>
              <span>{t('minuteTotal', { count: totalMinutes(draft) })}</span></div>
            {draft.stages.map((stage, index) => <fieldset className="stage-box" key={index}>
              <legend>{t('stage')} {index + 1}</legend>
              <div className="stage-head">
                <label>{t('stageName')}<input value={stage.name} maxLength={160} required
                  onChange={event => updateStage(index, { name: event.target.value })} /></label>
                <label>{t('minutes')}<input type="number" min="1" max="480" step="1" value={stage.minutes || ''} required
                  onChange={event => updateStage(index, { minutes: Number(event.target.value) })} /></label>
                <button className="icon-button danger-outline" type="button" title={t('removeStage')} aria-label={t('removeStage')}
                  onClick={() => edit({ ...draft, stages: draft.stages.filter((_, at) => at !== index) })}><Trash2 /></button>
              </div>
              <div className="form-grid">{stageFields.map(([key, label]) => <label key={key}>{t(label)}
                <textarea rows={2} maxLength={2000} value={stage[key]}
                  onChange={event => updateStage(index, { [key]: event.target.value })} /></label>)}</div>
            </fieldset>)}
            <button type="button" className="button secondary fit" disabled={draft.stages.length >= 30}
              onClick={() => edit({ ...draft, stages: [...draft.stages, newStage()] })}><Plus />{t('addStage')}</button>
          </section>
          <details className="panel workspace-panel lesson-extra">
            <summary>{t('planSupplement')}</summary>
            <div className="form-grid">{supplementalFields.map(([key, label]) => <label key={key}>{t(label)}
              <textarea rows={2} maxLength={4000} value={draft.fields[key]} onChange={event => change(key, event.target.value)} /></label>)}</div>
          </details>
          <div className="action-row">
            <button type="submit" className="button primary" disabled={!user}><FileText />{t(action.busy ? 'creatingPdf' : 'createPdf')}</button>
            <button type="button" className="button secondary" onClick={() => void saveDraft()}><Save />{t('saveDraft')}</button>
          </div>
          <ActionFeedback action={action} />
        </fieldset>
      </form>
      <div className="workspace-stack">
        <TeacherPdfList kind="lesson" files={files} />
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
