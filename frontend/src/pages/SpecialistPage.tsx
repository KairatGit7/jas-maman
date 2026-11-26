import { BookOpen, ClipboardList, FileText, FolderOpen, House, LifeBuoy, PanelLeftClose, PanelLeftOpen, Settings2, UserRound } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { Link, useLocation, useSearchParams } from 'react-router'
import { Brand, Controls, SITE_NAME } from '../components/Shell'
import { Notice } from '../components/Feedback'
import { Logout } from '../components/Logout'
import { useText, type Message } from '../i18n/preferences'
import { DevelopmentPage } from '../features/specialist/Development'
import { WorkspaceHome } from '../features/specialist/Home'
import { LessonPage } from '../features/specialist/Lesson'
import { LessonStartPage } from '../features/specialist/LessonStart'
import { DocumentLibrary } from '../features/specialist/Library'
import { PersonalPage, WorkspaceSettings } from '../features/specialist/Personal'
import { SupportPage } from '../features/specialist/Support'
import { workspaceSections, workspaceUrl, type WorkspaceSection } from '../features/specialist/navigation'
import '../styles/workspace.css'

const sections = {
  home: { label: 'home', Icon: House, Page: WorkspaceHome },
  documents: { label: 'regulations', Icon: BookOpen, Page: DocumentLibrary },
  support: { label: 'support', Icon: LifeBuoy, Page: SupportPage },
  lesson: { label: 'lesson', Icon: ClipboardList, Page: LessonPage },
  'lesson-start': { label: 'lessonStart', Icon: FileText, Page: LessonStartPage },
  development: { label: 'development', Icon: FolderOpen, Page: DevelopmentPage },
  personal: { label: 'personal', Icon: UserRound, Page: PersonalPage },
  settings: { label: 'settings', Icon: Settings2, Page: WorkspaceSettings },
} as const satisfies Record<WorkspaceSection, { label: Message; Icon: typeof House; Page: () => React.ReactNode }>

export function SpecialistPage() {
  const { t } = useText()
  const { state } = useLocation()
  const [params] = useSearchParams()
  const requestedSection = params.get('section')
  const selected = workspaceSections.find(section => section === requestedSection) ??
    (requestedSection === 'assistant' ? 'support' : 'home')
  const { Page } = sections[selected]
  const [collapsed, setCollapsed] = useState(() => window.matchMedia('(max-width: 700px)').matches)
  const main = useRef<HTMLElement>(null)
  useEffect(() => {
    window.scrollTo(0, 0)
    main.current?.focus({ preventScroll: true })
  }, [selected])

  return <div className={`admin-layout specialist-workspace ${collapsed ? 'collapsed' : ''}`}>
    <header className="app-top">
      <Link to="/dashboard" aria-label={SITE_NAME}><Brand /></Link>
      <div className="top-context"><span>{t('workspace')}</span></div>
      <Controls />
    </header>
    <div className="admin-body">
      <aside className="side-nav workspace-nav">
        <div className="side-title">{!collapsed && <span>{t('navigation')}</span>}
          <button type="button" className="icon-button" aria-label={t(collapsed ? 'expand' : 'collapse')}
            aria-expanded={!collapsed} onClick={() => setCollapsed(!collapsed)}>
            {collapsed ? <PanelLeftOpen /> : <PanelLeftClose />}
          </button>
        </div>
        <nav aria-label={t('navigation')}>
          {workspaceSections.map(section => {
            const { label, Icon } = sections[section]
            const active = selected === section
            return <Link className={`nav-link ${active ? 'current' : ''}`} key={section} to={workspaceUrl(section)}
              title={t(label)} aria-label={t(label)} aria-current={active ? 'page' : undefined}>
              <Icon />{!collapsed && <span>{t(label)}</span>}
            </Link>
          })}
        </nav>
        <div className="side-bottom"><Logout compact={collapsed} nav /></div>
      </aside>
      <main className="admin-main workspace-main" id="main" tabIndex={-1} ref={main}>
        {selected === 'home' && state?.adminDenied && <Notice>{t('accessDenied')}</Notice>}
        <Page key={selected} />
      </main>
    </div>
  </div>
}
