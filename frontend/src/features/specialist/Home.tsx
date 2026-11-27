import { ArrowRight, BookOpen, ClipboardList, FileText, FolderOpen, LifeBuoy, Plus } from 'lucide-react'
import { useCallback } from 'react'
import { Link } from 'react-router'
import { useResource } from '../../hooks/useResource'
import { useText } from '../../i18n/preferences'
import { workspaceService } from '../../services/workspace'
import { useSession } from '../auth/session'
import { mergeDocuments } from './catalog'
import { SavedList } from './Library'
import { workspaceUrl } from './navigation'
import { RequestRows } from './Personal'
import { ResourceFeedback } from './shared'

const links = [
  { section: 'documents', label: 'regulations', Icon: BookOpen },
  { section: 'support', label: 'support', Icon: LifeBuoy },
  { section: 'lesson', label: 'lesson', Icon: ClipboardList },
  { section: 'development', label: 'development', Icon: FolderOpen },
] as const
const recentRequests = (signal: AbortSignal) => workspaceService.history(1, signal)

export function WorkspaceHome() {
  const { t, lang, date } = useText()
  const { user } = useSession()
  const loadProfile = useCallback((signal: AbortSignal) => workspaceService.profile(user!, signal), [user?.id, user?.username])
  const profile = useResource(loadProfile)
  const catalog = useResource(workspaceService.documents)
  const saved = useResource(workspaceService.saved)
  const plans = useResource(workspaceService.plans)
  const requests = useResource(recentRequests)
  const name = (profile.data?.fullName || user?.fullName || t('specialist')).trim().split(/\s+/)[0]
  const docs = mergeDocuments(catalog.data).sort((a, b) => b.adoptedAt.localeCompare(a.adoptedAt))

  return <div className="workspace-stack">
    <header className="workspace-welcome">
      <div><h1>{t('greeting', { name })}</h1><p>{t('greetingHelp')}</p></div>
      <div className="action-row">
        {__JAS_CABINET__ && <a className="button secondary" href="/cabinet"><FileText />{t('applicationsCabinet')}</a>}
        <Link className="button primary" to={workspaceUrl('lesson')}><Plus />{t('newPlan')}</Link>
      </div>
    </header>
    <section className="panel workspace-panel">
      <div className="workspace-section-heading"><h2>{t('quickAccess')}</h2></div>
      <div className="quick-links">{links.map(({ section, label, Icon }) =>
        <Link key={section} to={workspaceUrl(section)}><span className="list-icon"><Icon /></span><span>{t(label)}</span><ArrowRight /></Link>)}</div>
    </section>
    <div className="workspace-columns home-columns">
      <div className="workspace-stack">
        <section className="panel workspace-panel">
          <div className="workspace-section-heading"><h2>{t('recentDocuments')}</h2><Link className="text-link" to={workspaceUrl('documents')}>{t('browse')}</Link></div>
          <ul className="workspace-list">{docs.slice(0, 3).map(item => <li className="workspace-row compact-row" key={item.id}>
            <span className="list-icon"><FileText /></span>
            <div className="workspace-row-body"><Link className="row-title" to={workspaceUrl('documents', { item: item.id })}>{item.title[lang]}</Link>
              <p>{item.number && `№ ${item.number} · `}{date(item.adoptedAt, 'long')}</p></div>
          </li>)}</ul>
        </section>
        <section className="panel workspace-panel">
          <div className="workspace-section-heading"><h2>{t('savedContent')}</h2></div>
          <ResourceFeedback resource={saved} />
          {saved.data && <SavedList documents={docs} items={saved.data.slice(0, 4)} />}
        </section>
      </div>
      <div className="workspace-stack">
        <section className="panel workspace-panel">
          <div className="workspace-section-heading"><h2>{t('recentActivity')}</h2><Link className="text-link" to={workspaceUrl('personal')}>{t('browse')}</Link></div>
          <ResourceFeedback resource={plans} />
          {plans.data?.length ? <ul className="workspace-list">{plans.data.slice(0, 2).map(plan => <li className="workspace-row compact-row" key={plan.id}>
            <span className="list-icon"><ClipboardList /></span>
            <div className="workspace-row-body"><Link className="row-title" to={workspaceUrl('lesson', { plan: plan.id })}>{plan.fields.topic}</Link>
              <p>{t('lesson')} · {date(plan.updatedAt, true)}</p></div></li>)}</ul> : null}
          <ResourceFeedback resource={requests} />
          {requests.data && <RequestRows rows={requests.data.items.slice(0, 3)} />}
        </section>
      </div>
    </div>
  </div>
}
