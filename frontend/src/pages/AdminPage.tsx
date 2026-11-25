import { Activity, ClipboardList, LayoutDashboard, PanelLeftClose, PanelLeftOpen, Settings2, UsersRound } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { Link, Navigate, NavLink, Route, Routes, useLocation, useMatch } from 'react-router'
import { isDemo } from '../api/client'
import { Logout } from '../components/Logout'
import { Brand, Controls } from '../components/Shell'
import { Overview } from '../features/admin/Charts'
import { Avatar, Directory } from '../features/admin/Directory'
import { RequestList } from '../features/admin/UserDetail'
import { useSession } from '../features/auth/session'
import { useText } from '../i18n/preferences'
import { adminService } from '../services/admin'

const navigation = [
  { key: 'home', to: '/admin', icon: LayoutDashboard },
  { key: 'users', to: '/admin/users', icon: UsersRound },
  { key: 'requests', to: '/admin/requests', icon: ClipboardList },
  { key: 'statistics', to: '/admin/statistics', icon: Activity },
  { key: 'settings', to: '/admin/settings', icon: Settings2 },
] as const

export function AdminPage() {
  const { t } = useText()
  const { user } = useSession()
  const [collapsed, setCollapsed] = useState(() => window.matchMedia('(max-width: 700px)').matches)
  const usersPage = useMatch('/admin/users')
  const { pathname } = useLocation()
  const main = useRef<HTMLElement>(null)

  useEffect(() => {
    window.scrollTo(0, 0)
    main.current?.focus({ preventScroll: true })
  }, [pathname])

  return <div className={`admin-layout ${collapsed ? 'collapsed' : ''}`}>
    <header className="app-top admin-top">
      <Link to="/admin" aria-label="Жас маман"><Brand /></Link>
      <div className="top-context"><span>{t('adminPanel')}</span></div>
      <Controls />
      {user && <div className="top-profile"><Avatar name={user.fullName} /><span>{t('admin')}</span></div>}
    </header>
    <div className={`admin-body ${usersPage ? '' : 'with-directory'}`}>
      <aside className="side-nav">
        <div className="side-title">{!collapsed && <span>{t('navigation')}</span>}
          <button type="button" className="icon-button" aria-label={t(collapsed ? 'expand' : 'collapse')}
            aria-expanded={!collapsed} title={t(collapsed ? 'expand' : 'collapse')} onClick={() => setCollapsed(!collapsed)}>
            {collapsed ? <PanelLeftOpen /> : <PanelLeftClose />}
          </button>
        </div>
        <nav aria-label={t('navigation')}>
          {navigation.map(({ key, to, icon: Icon }) => <NavLink end to={to}
            className={({ isActive }) => isActive ? 'nav-link current' : 'nav-link'}
            key={key} title={t(key)} aria-label={t(key)}><Icon />{!collapsed && <span>{t(key)}</span>}</NavLink>)}
        </nav>
        <div className="side-bottom"><Logout compact={collapsed} nav /></div>
      </aside>
      <main className="admin-main" id="main" tabIndex={-1} ref={main}>
        <Routes>
          <Route index element={<Overview key="home" />} />
          <Route path="users" element={<section className="overview">
            <div className="overview-head"><h1>{t('users')}</h1></div>
            <Directory fullPage />
          </section>} />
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
  const { t, theme, setTheme, lang, setLang } = useText()
  return <section className="overview">
    <div className="overview-head"><h1>{t('settings')}</h1></div>
    <div className="panel chart-panel settings-grid">
      <label><span id="settings-language">{t('language')}</span><select aria-labelledby="settings-language" value={lang} onChange={event => setLang(event.target.value === 'ru' ? 'ru' : 'kk')}>
        <option value="kk" lang="kk">Қазақша</option><option value="ru" lang="ru">Русский</option>
      </select></label>
      <label><span id="settings-theme">{t('theme')}</span><select aria-labelledby="settings-theme" value={theme} onChange={event => setTheme(event.target.value === 'dark' ? 'dark' : 'light')}>
        <option value="light">{t('light')}</option><option value="dark">{t('dark')}</option>
      </select></label>
      {isDemo && <p className="demo-label"><span className="demo-dot" aria-hidden="true" />{t('demo')}</p>}
      {__JAS_CABINET__ && <a className="button secondary fit" href="/cabinet"><ClipboardList />{t('reviewApplications')}</a>}
    </div>
  </section>
}
