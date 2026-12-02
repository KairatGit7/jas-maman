import { ArrowDownToLine, FileText, FolderOpen, Plus, Trash2 } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Dialog } from '../../components/Dialog'
import { useResource } from '../../hooks/useResource'
import { useText } from '../../i18n/preferences'
import { trackActivity, workspaceService } from '../../services/workspace'
import { reviewService } from '../../services/reviews'
import { developmentKinds, type DevelopmentInput, type DevelopmentKind, type DevelopmentRecord } from '../../types/workspace'
import { MyRating } from '../reviews/Rating'
import { SubmissionHistory } from '../reviews/Submissions'
import { downloadBlob, fileTypes, validAttachment } from './files'
import { ActionFeedback, PageHeading, ResourceFeedback, SectionTabs, useWorkspaceAction } from './shared'

export function DevelopmentPage() {
  const { t, date } = useText()
  const [kind, setKind] = useState<DevelopmentKind>('courses')
  const [editor, setEditor] = useState<DevelopmentRecord | 'new'>()
  const list = useResource(workspaceService.development)
  const action = useWorkspaceAction()
  const [submissionVersion, setSubmissionVersion] = useState(0)
  useEffect(() => { void trackActivity('visit', 'development') }, [])
  const records = list.data?.filter(item => item.kind === kind) ?? []
  return <div className="workspace-stack">
    <PageHeading title="development" detail="devIntro" action={<button type="button" className="button primary"
      disabled={!list.data} onClick={() => { action.clear(); setEditor('new') }}><Plus />{t('addRecord')}</button>} />
    <MyRating />
    <section className="panel workspace-panel">
      <SectionTabs label="development" items={developmentKinds.map(value => ({ value, label: value }))} active={kind} onChange={setKind} />
      <ActionFeedback action={action} />
      <ResourceFeedback resource={list} />
      {list.data && (records.length ? <ul className="workspace-list">
        {records.map(item => <li key={item.id} className="workspace-row">
          <span className="list-icon"><FolderOpen /></span>
          <div className="workspace-row-body"><button type="button" className="row-title" onClick={() => { action.clear(); setEditor(item) }}>{item.title}</button>
            {item.description && <p>{item.description}</p>}
            <div className="row-meta">{item.date && <time dateTime={item.date}>{date(item.date)}</time>}
              {item.attachment && <span>{item.attachment.name}</span>}</div></div>
          <div className="action-row">
            <button type="button" className="button secondary" onClick={() => { action.clear(); setEditor(item) }}>{t('edit')}</button>
            <button type="button" className="button primary" disabled={action.busy}
              onClick={() => void action.act(() => reviewService.submitDevelopment(item.id), 'workSent').then(sent => {
                if (sent) setSubmissionVersion(value => value + 1)
              })}>{t('sendForReview')}</button>
          </div>
        </li>)}
      </ul> : <p className="empty">{t('devEmpty')}</p>)}
    </section>
    <SubmissionHistory key={submissionVersion} kind="development" />
    {editor && <RecordEditor initial={editor === 'new' ? undefined : editor} kind={kind} close={() => setEditor(undefined)}
      saved={message => {
        setEditor(undefined)
        list.refresh()
        void action.act(async () => undefined, message)
      }} />}
  </div>
}

function RecordEditor({ initial, kind, close, saved }: {
  initial?: DevelopmentRecord; kind: DevelopmentKind; close: () => void; saved: (message: 'recordSaved' | 'recordRemoved') => void
}) {
  const { t, date } = useText()
  const action = useWorkspaceAction()
  const [confirm, setConfirm] = useState(false)
  return <Dialog title={t(initial ? 'editRecord' : 'addRecord')} close={() => { if (!action.busy) close() }} drawer>
    <form className="workspace-form" onSubmit={event => {
      event.preventDefault()
      if (confirm) return
      const values = new FormData(event.currentTarget)
      const value = (key: string) => String(values.get(key) ?? '').trim()
      const input: DevelopmentInput = { kind: value('kind') as DevelopmentKind, title: value('title'), description: value('description'), date: value('date') }
      const file = values.get('file')
      action.clear()
      if (input.title.length < 2) { action.setProblem('invalidData'); return }
      if (file instanceof File && file.name && !validAttachment(file)) { action.setProblem('tooLargeFile'); return }
      void action.act(() => workspaceService.saveRecord(input, file instanceof File && file.name ? file : undefined, initial?.id))
        .then(result => { if (result) saved('recordSaved') })
    }}>
      <label>{t('development')}<select name="kind" defaultValue={initial?.kind ?? kind}>
        {developmentKinds.map(value => <option key={value} value={value}>{t(value)}</option>)}</select></label>
      <label>{t('recordTitle')}<input name="title" defaultValue={initial?.title} maxLength={160} required /></label>
      <label>{t('entryDate')}<input name="date" type="date" defaultValue={initial?.date} /></label>
      <label>{t('recordDescription')}<textarea name="description" rows={4} defaultValue={initial?.description} maxLength={4000} /></label>
      <label>{t('attachment')}<input name="file" type="file" accept={fileTypes.join(',')} aria-describedby="record-attachments" /></label>
      <p className="field-hint" id="record-attachments">{t('allowedAttachments')}</p>
      {initial?.attachment && <div className="record-file">
        <FileText /><span>{initial.attachment.name}</span>
        <button type="button" className="icon-button" aria-label={t('download')} title={t('download')} disabled={action.busy}
          onClick={() => void action.act(async () => downloadBlob(await workspaceService.attachment(initial.id), initial.attachment!.name))}><ArrowDownToLine /></button>
      </div>}
      {initial && <p className="muted field-hint">{date(initial.updatedAt, true)}</p>}
      <ActionFeedback action={action} />
      {confirm && initial ? <div className="stack-sm">
        <strong>{t('removeRecordTitle')}</strong>
        <div className="action-row">
          <button className="button danger" type="button" disabled={action.busy}
            onClick={() => void action.act(() => workspaceService.deleteRecord(initial.id)).then(result => { if (result) saved('recordRemoved') })}>{t('remove')}</button>
          <button className="button secondary" type="button" disabled={action.busy} onClick={() => setConfirm(false)}>{t('cancel')}</button>
        </div>
      </div> : <div className="action-row">
        <button className="button primary" type="submit" disabled={action.busy}>{t(action.busy ? 'saving' : 'save')}</button>
        {initial && <button className="button secondary danger-outline" type="button" disabled={action.busy} onClick={() => setConfirm(true)}><Trash2 />{t('remove')}</button>}
      </div>}
    </form>
  </Dialog>
}
