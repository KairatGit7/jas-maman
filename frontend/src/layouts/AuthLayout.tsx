import { ArrowUpRight } from 'lucide-react'
import { useText } from '../i18n/preferences'
import { Brand, Controls } from '../components/Shell'

export function AuthLayout({ children }: { children: React.ReactNode }) {
  const { t } = useText()
  return <div className="auth-layout">
    <aside className="auth-identity">
      <Brand markOnly />
      <div className="identity-copy">
        <p>{t('platform')}</p>
        <h2>Жас маман</h2>
      </div>
      <div className="blueprint" aria-hidden="true">
        <div className="plan-line plan-horizontal" /><div className="plan-line plan-vertical" />
        <div className="plan-outline plan-a" /><div className="plan-outline plan-b" />
        <div className="plan-outline plan-c" /><div className="plan-outline plan-d" />
        <div className="plan-circle" /><div className="plan-center" />
        <ArrowUpRight className="plan-arrow" />
      </div>
    </aside>
    <div className="auth-content">
      <header className="auth-top"><Controls /></header>
      <main className="auth-main" id="main" tabIndex={-1}>{children}</main>
    </div>
  </div>
}
