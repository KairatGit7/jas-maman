import { Download, FileText, Trash2 } from 'lucide-react'
import { useCallback, useState } from 'react'
import { Dialog } from '../../components/Dialog'
import { useResource } from '../../hooks/useResource'
import { useText } from '../../i18n/preferences'
import { workspaceService } from '../../services/workspace'
import type { TeacherPdf, TeacherPdfKind } from '../../types/workspace'
import { downloadBlob } from './files'
import { ActionFeedback, ResourceFeedback, useWorkspaceAction } from './shared'

export function useTeacherPdfs(kind: TeacherPdfKind) {
  const load = useCallback((signal: AbortSignal) => workspaceService.teacherPdfs(kind, signal), [kind])
  return useResource(load)
}

export function TeacherPdfList({ kind, files }: { kind: TeacherPdfKind; files: ReturnType<typeof useTeacherPdfs> }) {
  const { t, date, number } = useText()
  const action = useWorkspaceAction()
  const [pendingDelete, setPendingDelete] = useState<TeacherPdf>()

  async function remove(item: TeacherPdf) {
    const result = await action.act(() => workspaceService.removeTeacherPdf(kind, item.id), 'pdfDeleted')
    if (result) {
      setPendingDelete(undefined)
      files.refresh()
    }
  }

  return <aside className="panel workspace-panel teacher-pdf-list" aria-labelledby="teacher-pdf-heading">
    <div className="workspace-section-heading"><h2 id="teacher-pdf-heading">{t('createdPdfs')}</h2></div>
    <ResourceFeedback resource={files} />
    {!pendingDelete && <ActionFeedback action={action} />}
    {files.data && (files.data.length ? <ul className="workspace-list">
      {files.data.map(item => <li className="workspace-row teacher-pdf-row" key={item.id}>
        <span className="list-icon"><FileText aria-hidden="true" /></span>
        <div className="workspace-row-body">
          <strong>{item.title}</strong>
          <div className="row-meta">
            <time dateTime={item.createdAt}>{date(item.createdAt, true)}</time>
            <span>{t('pdfSize', { count: number(Math.max(1, Math.round(item.sizeBytes / 1024))) })}</span>
          </div>
        </div>
        <div className="teacher-pdf-actions">
          <button type="button" className="icon-button" title={t('downloadPdf')} aria-label={t('downloadPdf')}
            disabled={action.busy} onClick={() => void action.act(async () => {
              const content = await workspaceService.getTeacherPdf(kind, item.id)
              downloadBlob(content, item.title.slice(0, 120) + '.pdf')
            })}><Download /></button>
          <button type="button" className="icon-button danger-outline" title={t('deletePdf')} aria-label={t('deletePdf')}
            disabled={action.busy} onClick={() => { action.clear(); setPendingDelete(item) }}><Trash2 /></button>
        </div>
      </li>)}
    </ul> : <p className="empty">{t('noCreatedPdfs')}</p>)}
    {pendingDelete && <Dialog title={t('deletePdfConfirm')} close={() => { if (!action.busy) setPendingDelete(undefined) }}>
      <p>{pendingDelete.title}</p>
      <ActionFeedback action={action} />
      <div className="action-row">
        <button type="button" className="button danger" disabled={action.busy} onClick={() => void remove(pendingDelete)}>{t('remove')}</button>
        <button type="button" className="button secondary" disabled={action.busy}
          onClick={() => { action.clear(); setPendingDelete(undefined) }}>{t('cancel')}</button>
      </div>
    </Dialog>}
  </aside>
}
