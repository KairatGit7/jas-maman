import { FileText } from 'lucide-react'
import { useState } from 'react'
import { useText } from '../../i18n/preferences'
import { workspaceService } from '../../services/workspace'
import type { LessonStartFields } from '../../types/workspace'
import { useSession } from '../auth/session'
import { LessonDateField, parseLessonDate } from './LessonDateField'
import { newStart, startDetails, startFields } from './lesson-format'
import { ActionFeedback, PageHeading, useWorkspaceAction } from './shared'
import { TeacherPdfList, useTeacherPdfs } from './TeacherPdfs'

export function LessonStartPage() {
  const { t, lang } = useText()
  const { user } = useSession()
  const [fields, setFields] = useState(newStart)
  const action = useWorkspaceAction()
  const files = useTeacherPdfs('start')
  const change = (key: keyof LessonStartFields, value: string) => setFields(previous => ({ ...previous, [key]: value }))

  return <div className="workspace-stack">
    <PageHeading title="lessonStart" />
    <div className="workspace-columns lesson-columns">
      <form className="panel workspace-panel workspace-form teacher-document-form" noValidate onSubmit={event => {
        event.preventDefault()
        const date = parseLessonDate(fields.date)
        if (date === null) { action.setProblem('invalidLessonDate'); return }
        if (!fields.group.trim() || !fields.date || !fields.topic.trim()) { action.setProblem('pdfRequired'); return }
        void action.act(() => workspaceService.createLessonStartPdf({ ...fields, date }, lang), 'pdfCreated')
          .then(result => { if (result) files.refresh() })
      }}>
        <fieldset className="workspace-form" disabled={action.busy}>
          <div className="form-grid">
            <label className="wide-field">{t('teacherName')}<input readOnly value={user?.fullName ?? ''} /></label>
            {startFields.map(([key, label], index) => key === 'date' ?
              <LessonDateField key={key} value={fields.date} onChange={value => change(key, value)} /> :
              <label key={key} className={key === 'topic' ? 'wide-field' : undefined}>
              {t(label)}<input maxLength={160} required={index < 3}
                value={fields[key]} onChange={event => change(key, event.target.value)} /></label>)}
            {startDetails.map(([key, label]) => <label key={key} className="wide-field">{t(label)}
              <textarea rows={3} maxLength={4000} value={fields[key]} onChange={event => change(key, event.target.value)} /></label>)}
          </div>
          <ActionFeedback action={action} />
          <button className="button primary fit" type="submit" disabled={!user}><FileText />{t(action.busy ? 'creatingPdf' : 'createPdf')}</button>
        </fieldset>
      </form>
      <TeacherPdfList kind="start" files={files} />
    </div>
  </div>
}
