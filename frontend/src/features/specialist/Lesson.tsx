import { ArrowDownToLine, Eye, FileText, Plus, Printer, Save, Trash2 } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { useSearchParams } from 'react-router'
import { useSession } from '../auth/session'
import { useResource } from '../../hooks/useResource'
import { useText } from '../../i18n/preferences'
import { workspaceService } from '../../services/workspace'
import type { LessonDraft, LessonFields, LessonPlan, Stage } from '../../types/workspace'
import { officialLink, regulatoryDocuments } from './catalog'
import { downloadBlob } from './files'
import { contentFields, identityFields, newLesson, newStage, stageColumns, stageMinutesValid, supplementalFields, totalMinutes, visibleSupplement } from './lesson-format'
import { ActionFeedback, PageHeading, ResourceFeedback, useWorkspaceAction } from './shared'

export function LessonPage() {
  const { t, lang, date } = useText()
  const { user } = useSession()
  const [params, setParams] = useSearchParams()
  const planParameter = params.get('plan')
  const plans = useResource(workspaceService.plans)
  const [draft, setDraft] = useState(() => newLesson(user?.fullName ?? ''))
  const [planId, setPlanId] = useState<string>()
  const [dirty, setDirty] = useState(false)
  const [preview, setPreview] = useState(false)
  const action = useWorkspaceAction()
  const exportAction = useWorkspaceAction()
  const loaded = useRef<string | null>(null)
  const source = officialLink(regulatoryDocuments[0].source[lang])

  useEffect(() => {
    if (!planParameter || loaded.current === planParameter) return
    const plan = plans.data?.find(item => item.id === planParameter)
    if (plan) {
      loaded.current = plan.id
      setDraft({ fields: plan.fields, stages: plan.stages, template: plan.template })
      setPlanId(plan.id)
      setDirty(false)
    }
  }, [planParameter, plans.data])

  function edit(next: LessonDraft) {
    setDraft(next)
    setDirty(true)
  }
  function updateField(key: keyof LessonFields, value: string) { edit({ ...draft, fields: { ...draft.fields, [key]: value } }) }
  function updateStage(index: number, update: Partial<Stage>) {
    edit({ ...draft, stages: draft.stages.map((stage, i) => i === index ? { ...stage, ...update } : stage) })
  }
  function choose(plan?: LessonPlan) {
    if (dirty && !window.confirm(t('planLocalChanges'))) return
    loaded.current = plan?.id ?? null
    setDraft(plan ?? newLesson(user?.fullName ?? ''))
    setPlanId(plan?.id)
    setParams(plan ? { section: 'lesson', plan: plan.id } : { section: 'lesson' }, { replace: true })
    setPreview(false)
    setDirty(false)
    action.clear()
  }
  function validate() {
    if (draft.fields.topic.trim().length < 2) { action.setProblem('planTitleRequired'); return false }
    if (!stageMinutesValid(draft)) { action.setProblem('invalidDuration'); return false }
    return true
  }
  async function save() {
    if (!validate()) return
    const result = await action.act(() => workspaceService.savePlan(draft, planId), 'planSaved')
    if (result) {
      loaded.current = result.value.id
      setPlanId(result.value.id)
      setParams({ section: 'lesson', plan: result.value.id }, { replace: true })
      setDirty(false)
      plans.refresh()
    }
  }
  async function exportPlan() {
    if (!validate()) return
    await exportAction.act(async () => {
      const { lessonDocx } = await import('./lesson-docx')
      downloadBlob(await lessonDocx(draft, t), draft.fields.topic.trim().slice(0, 100) + '.docx')
    })
  }

  return <div className="workspace-stack">
    <PageHeading title="lesson" detail="lessonIntro" action={<button className="button secondary" type="button"
      disabled={action.busy} onClick={() => choose()}><Plus />{t('newPlan')}</button>} />
    <div className="workspace-columns lesson-columns">
      <div className="workspace-stack lesson-editor">
        <div className="workspace-tools lesson-tools">
          <button type="button" className="button primary" disabled={action.busy} onClick={() => void save()}><Save />{t(action.busy ? 'saving' : 'saveDraft')}</button>
          <button type="button" className="button secondary" onClick={() => setPreview(!preview)}><Eye />{t(preview ? 'returnEditor' : 'preview')}</button>
          <button type="button" className="button secondary" disabled={exportAction.busy} onClick={() => void exportPlan()}><ArrowDownToLine />{t('exportDocx')}</button>
          {preview && <button type="button" className="button secondary" onClick={() => { if (validate()) window.print() }}><Printer />{t('print')}</button>}
        </div>
        <ActionFeedback action={action} /><ActionFeedback action={exportAction} />
        {preview ? <LessonPaper draft={draft} /> : <fieldset disabled={action.busy} className="workspace-stack lesson-fields">
          <section className="panel workspace-panel workspace-form">
            <div className="workspace-section-heading"><h2>{t('planBase')}</h2>
              {source && <a href={source} className="text-link" rel="noreferrer" target="_blank">{t('officialTemplate')}</a>}</div>
            <div className="form-grid">
              <label className="wide-field">{t('planTemplate')}<select value={draft.template} onChange={event => edit({ ...draft,
                template: event.target.value === 'extended' ? 'extended' : 'tvet',
              })}><option value="tvet">{t('tvetTemplate')}</option><option value="extended">{t('extendedTemplate')}</option></select></label>
              {identityFields.map(([key, label]) => <label key={key}>{t(label)}
                <input type={key === 'date' ? 'date' : 'text'} value={draft.fields[key]} maxLength={160} onChange={event => updateField(key, event.target.value)} /></label>)}
            </div>
          </section>
          <section className="panel workspace-panel workspace-form">
            <div className="workspace-section-heading"><h2>{t('planContent')}</h2></div>
            {contentFields.map(([key, label]) => <label key={key}>{t(label)}
              <textarea rows={3} maxLength={4000} value={draft.fields[key]} onChange={event => updateField(key, event.target.value)} /></label>)}
          </section>
          <section className="panel workspace-panel workspace-form">
            <div className="workspace-section-heading"><h2>{t('progressStages')}</h2><span>{t('minuteTotal', { count: totalMinutes(draft) })}</span></div>
            {draft.stages.map((stage, index) => <fieldset className="stage-box" key={index}>
              <legend>{t('stage')} {index + 1}</legend>
              <div className="stage-head">
                <label>{t('stageName')}<input value={stage.name} maxLength={160} onChange={event => updateStage(index, { name: event.target.value })} /></label>
                <label>{t('minutes')}<input type="number" min="1" max="480" step="1" value={stage.minutes || ''}
                  onChange={event => updateStage(index, { minutes: Number(event.target.value) })} /></label>
                <button className="icon-button danger-outline" type="button" title={t('removeStage')} aria-label={t('removeStage')}
                  onClick={() => edit({ ...draft, stages: draft.stages.filter((_, at) => at !== index) })}><Trash2 /></button>
              </div>
              <div className="form-grid">{stageColumns.slice(2).map(([key, label]) => <label key={key}>{t(label)}
                <textarea rows={2} maxLength={2000} value={stage[key]} onChange={event => updateStage(index, { [key]: event.target.value })} /></label>)}</div>
            </fieldset>)}
            <button type="button" className="button secondary fit" disabled={draft.stages.length >= 30}
              onClick={() => edit({ ...draft, stages: [...draft.stages, newStage()] })}><Plus />{t('addStage')}</button>
          </section>
          <section className="panel workspace-panel workspace-form">
            <div className="workspace-section-heading"><h2>{t('planSupplement')}</h2></div>
            <div className="form-grid">{supplementalFields.map(([key, label]) => <label key={key}>{t(label)}
              <textarea rows={3} maxLength={4000} value={draft.fields[key]} onChange={event => updateField(key, event.target.value)} /></label>)}</div>
          </section>
        </fieldset>}
      </div>
      <section className="panel workspace-panel lesson-saved">
        <div className="workspace-section-heading"><h2>{t('myPlans')}</h2></div>
        <ResourceFeedback resource={plans} />
        {plans.data && (plans.data.length ? <ul className="workspace-list">{plans.data.map(plan =>
          <li className="workspace-row compact-row" key={plan.id}>
            <span className="list-icon"><FileText /></span>
            <div className="workspace-row-body"><button type="button" className="row-title" aria-current={plan.id === planId ? 'true' : undefined}
              disabled={action.busy} onClick={() => choose(plan)}>{plan.fields.topic}</button>
              <p>{date(plan.updatedAt, true)}</p></div>
          </li>)}</ul> : <p className="empty">{t('plansEmpty')}</p>)}
      </section>
    </div>
  </div>
}

function LessonPaper({ draft }: { draft: LessonDraft }) {
  const { t } = useText()
  const { fields, stages } = draft
  return <article className="panel workspace-panel lesson-paper">
    <header><p>{fields.organization}</p><h2>{t('lesson')}</h2><p>{fields.topic}</p></header>
    <dl className="print-meta">{identityFields.filter(([key]) => !['organization', 'topic', 'course', 'group', 'lessonType'].includes(key))
      .map(([key, label]) => <div key={key}><dt>{t(label)}</dt><dd>{fields[key] || '—'}</dd></div>)}</dl>
    <h3>1. {t('planBase')}</h3>
    <dl className="print-meta">{identityFields.filter(([key]) => ['course', 'group', 'lessonType'].includes(key))
      .map(([key, label]) => <div key={key}><dt>{t(label)}</dt><dd>{fields[key] || '—'}</dd></div>)}</dl>
    {contentFields.map(([key, label], index) => <section key={key}><h3>{index + 2}. {t(label)}</h3><p>{fields[key] || '—'}</p></section>)}
    <section><h3>5. {t('progressStages')}</h3><p>{t('minuteTotal', { count: totalMinutes(draft) })}</p>
      {stages.length > 0 && <div className="workspace-table-scroll"><table className="workspace-table">
        <thead><tr>{stageColumns.map(([key, label]) => <th key={key} scope="col">{t(label)}</th>)}</tr></thead>
        <tbody>{stages.map((stage, index) => <tr key={index}>{stageColumns.map(([key]) => <td key={key}>{stage[key] || '—'}</td>)}</tr>)}</tbody>
      </table></div>}
    </section>
    {visibleSupplement(draft).map(([key, label]) => <section key={key}><h3>{t(label)}</h3><p>{fields[key] || '—'}</p></section>)}
  </article>
}
