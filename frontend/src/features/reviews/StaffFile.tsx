import { useResource } from '../../hooks/useResource'
import { useText } from '../../i18n/preferences'
import { reviewService } from '../../services/reviews'
import { downloadBlob } from '../specialist/files'
import { ActionFeedback, ResourceFeedback, useWorkspaceAction } from '../specialist/shared'

export function StaffFile() {
  const { t } = useText()
  const result = useResource(reviewService.staffFile)
  const action = useWorkspaceAction()
  const name = result.data?.name
  const download = (exportAccounts: boolean, filename: string) =>
    void action.act(async () => downloadBlob(await reviewService.downloadStaff(exportAccounts), filename))
  return <section className="panel chart-panel admin-work">
    <h2>{t('staffFile')}</h2>
    <form className="stack-sm" onSubmit={event => {
      event.preventDefault()
      const form = event.currentTarget
      const file = new FormData(form).get('file')
      if (!(file instanceof File) || !file.size) { action.setProblem('required'); return }
      void action.act(() => reviewService.uploadStaff(file), 'staffFileSaved').then(saved => {
        if (saved) { form.reset(); result.refresh() }
      })
    }}>
      <label className="review-comment">{t('staffUpload')}<input name="file" type="file" accept=".csv,.xlsx" required /></label>
      <div className="action-row">
        <button type="submit" className="button primary" disabled={action.busy}>{t('upload')}</button>
        {name && <button type="button" className="button secondary" disabled={action.busy}
          onClick={() => download(false, name)}>{t('downloadWorkFile', { name })}</button>}
        <button type="button" className="button secondary" disabled={action.busy}
          onClick={() => download(true, 'young-specialists.csv')}>{t('staffExport')}</button>
      </div>
    </form>
    <ResourceFeedback resource={result} />
    <ActionFeedback action={action} />
  </section>
}
