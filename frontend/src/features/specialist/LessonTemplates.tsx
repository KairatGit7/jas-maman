import { Download, FileText } from 'lucide-react'
import { useResource } from '../../hooks/useResource'
import { useText } from '../../i18n/preferences'
import { workspaceService } from '../../services/workspace'
import { downloadBlob } from './files'
import { ActionFeedback, ResourceFeedback, useWorkspaceAction } from './shared'

export function LessonTemplates() {
  const { t } = useText()
  const templates = useResource(workspaceService.lessonTemplates)
  const action = useWorkspaceAction()
  return <aside className="panel workspace-panel" aria-labelledby="lesson-templates-heading">
    <div className="workspace-section-heading"><h2 id="lesson-templates-heading">{t('lessonTemplates')}</h2></div>
    <ResourceFeedback resource={templates} />
    <ActionFeedback action={action} />
    {templates.data && <ul className="workspace-list">
      {templates.data.map(item => <li className="workspace-row compact-row" key={item.id}>
        <span className="list-icon"><FileText aria-hidden="true" /></span>
        <span className="workspace-row-body">{item.name}</span>
        <button type="button" className="icon-button" title={t('download')}
          aria-label={t('downloadLessonTemplate', { name: item.name })} disabled={action.busy}
          onClick={() => void action.act(async () => {
            downloadBlob(await workspaceService.downloadLessonTemplate(item.id), item.name)
          })}><Download aria-hidden="true" /></button>
      </li>)}
    </ul>}
  </aside>
}
