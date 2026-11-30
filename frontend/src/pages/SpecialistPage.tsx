import { useEffect, useRef } from 'react'
import { Link, useLocation, useSearchParams } from 'react-router'
import { Brand, Controls, SITE_NAME } from '../components/Shell'
import { Notice } from '../components/Feedback'
import { HomeLink } from '../components/HomeLink'
import { Logout } from '../components/Logout'
import { useText } from '../i18n/preferences'
import { DevelopmentPage } from '../features/specialist/Development'
import { WorkspaceHome } from '../features/specialist/Home'
import { LessonPage } from '../features/specialist/Lesson'
import { DocumentLibrary } from '../features/specialist/Library'
import { PersonalPage, WorkspaceSettings } from '../features/specialist/Personal'
import { SupportPage } from '../features/specialist/Support'
import { workspaceSections, type WorkspaceSection } from '../features/specialist/navigation'
import { trackActivity } from '../services/workspace'
import '../styles/workspace.css'

const sections = {
  home: WorkspaceHome,
  documents: DocumentLibrary,
  support: SupportPage,
  lesson: LessonPage,
  development: DevelopmentPage,
  personal: PersonalPage,
  settings: WorkspaceSettings,
} satisfies Record<WorkspaceSection, () => React.ReactNode>

export function SpecialistPage() {
  const { t } = useText()
  const { state } = useLocation()
  const [params] = useSearchParams()
  const requestedSection = params.get('section')
  const selected = workspaceSections.find(section => section === requestedSection) ??
    (requestedSection === 'assistant' ? 'support' : 'home')
  const Page = sections[selected]
  const main = useRef<HTMLElement>(null)
  useEffect(() => {
    window.scrollTo(0, 0)
    main.current?.focus({ preventScroll: true })
    if (selected !== 'personal' && selected !== 'development') void trackActivity('visit', selected)
  }, [selected])

  return <div className="admin-layout">
    <header className="app-top">
      <Link to="/dashboard" aria-label={SITE_NAME}><Brand /></Link>
      <div className="top-context"><span>{t('workspace')}</span></div>
      <Controls />
      <Logout />
    </header>
    <main className="admin-main workspace-main" id="main" tabIndex={-1} ref={main}>
      {selected !== 'home' && <HomeLink />}
      {selected === 'home' && state?.adminDenied && <Notice>{t('accessDenied')}</Notice>}
      <Page key={selected} />
    </main>
  </div>
}
