import { Activity, ClipboardCheck, ClipboardList, Settings2, UsersRound } from 'lucide-react'
import { useEffect, useRef } from 'react'
import { Link, Navigate, Route, Routes, useLocation, useMatch } from 'react-router'
import { isDemo } from '../api/client'
import { Logout } from '../components/Logout'
import { HomeLink } from '../components/HomeLink'
import { Brand, Controls, SITE_NAME } from '../components/Shell'
import { Overview } from '../features/admin/Charts'
import { Avatar, Directory } from '../features/admin/Directory'
import { RequestList } from '../features/admin/UserDetail'
import { useSession } from '../features/auth/session'
import { StaffFile } from '../features/reviews/StaffFile'
import { AdminReviews } from '../features/reviews/Submissions'
import { useText } from '../i18n/preferences'
import { adminService } from '../services/admin'

const navigation = [
  { key: 'users', to: '/admin/users', tone: 'blue', icon: UsersRound },
  { key: 'workReviews', to: '/admin/reviews', tone: 'cyan', icon: ClipboardCheck },
  { key: 'requests', to: '/admin/requests', tone: 'green', icon: ClipboardList },
  { key: 'statistics', to: '/admin/statistics', tone: 'violet', icon: Activity },
  { key: 'settings', to: '/admin/settings', tone: 'amber', icon: Settings2 },
] as const

export function AdminPage() {
  const { t } = useText()
  const { user } = useSession()
  const usersPage = useMatch('/admin/users')
  const { pathname, search } = useLocation()
  const main = useRef<HTMLElement>(null)

  useEffect(() => {
    window.scrollTo(0, 0)
    main.current?.focus({ preventScroll: true })
  }, [pathname])

  return <div className="admin-layout">
    <header className="app-top admin-top">
      <Link to="/admin" aria-label={SITE_NAME}><Brand /></Link>
      <div className="top-context"><span>{t('adminPanel')}</span></div>
      <Controls />
      {user && <div className="top-profile"><Avatar name={user.fullName} /><span>{t('admin')}</span></div>}
      <Logout />
    </header>
    <div className={`admin-body ${usersPage ? '' : 'with-directory'}`}>
      <main className="admin-main" id="main" tabIndex={-1} ref={main}>
        {pathname !== '/admin' && pathname !== '/admin/' && <div className="overview"><HomeLink /></div>}
        <Routes>
          <Route index element={<>
            <nav className="overview admin-shortcuts" aria-label={t('navigation')}>
              <div className="quick-links">{navigation.map(({ key, to, tone, icon: Icon }) =>
                <Link key={key} to={to} data-tone={tone}>
                  <span className="quick-link-icon"><Icon aria-hidden="true" /></span>
                  <strong>{t(key)}</strong>
                </Link>)}</div>
            </nav>
            <Overview key="home" />
          </>} />
          <Route path="users" element={<section className="overview">
            <div className="overview-head"><h1>{t('users')}</h1></div>
            <StaffFile />
            <Directory fullPage />
          </section>} />
          <Route path="reviews" element={<AdminReviews key={search} />} />
          <Route path="requests" element={<section className="overview">
            <div className="overview-head"><h1>{t('requests')}</h1></div>
            <div className="panel chart-panel"><RequestList load={adminService.requests} /></div>
          </section>} />
          <Route path="statistics" element={<Overview key="statistics" statistics />} />
          <Route path="settings" element={<AdminSettings />} />
          <Route path="*" element={<Navigate to="/admin" replace />} />
        </Routes>
      </main>
      {!usersPage && <Directory />}
    </div>
  </div>
}

function AdminSettings() {
  const { t, lang, setLang } = useText()
  return <section className="overview">
    <div className="overview-head"><h1>{t('settings')}</h1></div>
    <div className="panel chart-panel settings-grid">
      <label><span id="settings-language">{t('language')}</span><select aria-labelledby="settings-language" value={lang} onChange={event => setLang(event.target.value === 'ru' ? 'ru' : 'kk')}>
        <option value="kk" lang="kk">Қазақша</option><option value="ru" lang="ru">Русский</option>
      </select></label>

      {isDemo && <p className="demo-label"><span className="demo-dot" aria-hidden="true" />{t('demo')}</p>}
    </div>
  </section>
}
