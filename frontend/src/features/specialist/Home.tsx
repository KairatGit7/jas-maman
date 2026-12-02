import { ArrowRight, BookOpen, Bot, ClipboardList, FileText, FolderOpen, LifeBuoy, Plus, UserRound } from 'lucide-react'
import { useCallback } from 'react'
import { Link } from 'react-router'
import { TalapLink } from '../../components/TalapLink'
import { ProfilePhoto } from '../../components/ProfilePhoto'
import { useResource } from '../../hooks/useResource'
import { useText } from '../../i18n/preferences'
import { workspaceService } from '../../services/workspace'
import { useSession } from '../auth/session'
import { MyRating } from '../reviews/Rating'
import { mergeDocuments } from './catalog'
import { SavedList } from './Library'
import { workspaceUrl } from './navigation'
import { RequestRows } from './Personal'
import { ResourceFeedback } from './shared'

const links = [
  { section: 'documents', label: 'regulations', detail: 'homeDocuments', tone: 'blue', Icon: BookOpen },
  { section: 'lesson', label: 'lesson', detail: 'homeLesson', tone: 'green', Icon: ClipboardList },
  { section: 'support', label: 'support', detail: 'homeSupport', tone: 'violet', Icon: LifeBuoy },
  { section: 'development', label: 'development', detail: 'homeDevelopment', tone: 'amber', Icon: FolderOpen },
  { section: 'support', tool: 'assistant', label: 'assistant', detail: 'homeAssistant', tone: 'cyan', Icon: Bot },
  { section: 'personal', label: 'personal', detail: 'personalActivity', tone: 'blue', Icon: UserRound },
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
  const fullName = profile.data?.fullName || user?.fullName || t('specialist')
  const name = fullName.trim().split(/\s+/)[0]
  const docs = mergeDocuments(catalog.data).sort((a, b) => b.adoptedAt.localeCompare(a.adoptedAt))

  return <div className="workspace-stack">
    <header className="workspace-welcome">
      <div className="welcome-identity">
        <Link className="welcome-photo" to={workspaceUrl('personal') + '#profile-photo-form'} aria-label={t('updatePhoto')}>
          <ProfilePhoto hasPhoto={profile.data?.hasPhoto ?? false} profileName={fullName} load={workspaceService.photo} />
        </Link>
        <div><h1>{t('greeting', { name })}</h1><p>{t('greetingHelp')}</p></div>
      </div>
      <div className="action-row">
        <Link className="button primary" to={workspaceUrl('lesson')}><Plus />{t('newPlan')}</Link>
      </div>
    </header>
    <section className="home-shortcuts">
      <div className="workspace-section-heading"><h2>{t('quickAccess')}</h2></div>
      <div className="quick-links">{links.map(item =>
        <Link key={item.label} data-tone={item.tone}
          to={workspaceUrl(item.section, 'tool' in item ? { tool: item.tool } : undefined)}>
          <span className="quick-link-icon"><item.Icon aria-hidden="true" /></span>
          <ArrowRight className="quick-link-arrow" aria-hidden="true" />
          <strong>{t(item.label)}</strong>
          <span>{t(item.detail)}</span>
        </Link>)}<TalapLink /></div>
    </section>
    <MyRating />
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
