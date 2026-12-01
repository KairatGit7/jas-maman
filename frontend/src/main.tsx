import { lazy, Suspense } from 'react'
import { createRoot } from 'react-dom/client'
import { BrowserRouter, Navigate, Outlet, Route, Routes } from 'react-router'
import '@fontsource-variable/manrope/index.css'
import '@fontsource-variable/ibm-plex-sans/index.css'
import './styles/app.css'
import { AuthPage, PasswordRecoveryPage } from './pages/AuthPages'
import { AuthLayout } from './layouts/AuthLayout'
import { Loading, Retry } from './components/Feedback'
import { homeFor, SessionProvider, useSession } from './features/auth/session'
import { Preferences, useText } from './i18n/preferences'
import type { Role } from './types/api'

const AdminPage = lazy(() => import('./pages/AdminPage').then(module => ({ default: module.AdminPage })))
const SpecialistPage = lazy(() => import('./pages/SpecialistPage').then(module => ({ default: module.SpecialistPage })))

function Guard({ role }: { role: Role }) {
  const session = useSession()
  const { t } = useText()
  if (session.phase === 'checking') return <AuthLayout><Loading showTip /></AuthLayout>
  if (session.phase === 'error') return <AuthLayout><Retry message={t(session.notice ?? 'unavailable')} retry={session.check} /></AuthLayout>
  if (!session.user) return <Navigate to="/" replace />
  if (session.user.role !== role) return <Navigate to={homeFor(session.user)} replace state={{ adminDenied: role === 'admin' }} />
  return <Outlet />
}

function Application() {
  const { t } = useText()
  return <>
    <a className="skip-link" href="#main">{t('skip')}</a>
    <Routes>
      <Route path="/" element={<AuthPage />} />
      <Route path="/register" element={<AuthPage register />} />
      <Route path="/reset-password" element={<PasswordRecoveryPage />} />
      <Route element={<Guard role="admin" />}><Route path="/admin/*" element={<Suspense fallback={<AuthLayout><Loading /></AuthLayout>}><AdminPage /></Suspense>} /></Route>
      <Route element={<Guard role="specialist" />}><Route path="/dashboard" element={<Suspense fallback={<AuthLayout><Loading showTip /></AuthLayout>}><SpecialistPage /></Suspense>} /></Route>
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  </>
}
createRoot(document.getElementById('root')!).render(
  <BrowserRouter><Preferences><SessionProvider><Application /></SessionProvider></Preferences></BrowserRouter>,
)
