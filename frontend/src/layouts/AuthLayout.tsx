import { BookOpen, ClipboardList, FolderOpen } from 'lucide-react'
import { useText } from '../i18n/preferences'
import { Brand, Controls, SITE_NAME } from '../components/Shell'

export function AuthLayout({ children }: { children: React.ReactNode }) {
  const { t } = useText()
  return <div className="auth-layout">
    <aside className="auth-identity">
      <Brand markOnly />
      <div className="identity-copy">
        <p>{t('platform')}</p>
        <h2>{SITE_NAME}</h2>
      </div>
      <div className="method-library" aria-hidden="true">
        <div className="method-sheet sheet-back" />
        <div className="method-sheet sheet-middle" />
        <div className="method-sheet sheet-front"><BookOpen /><div className="sheet-rule" /><div className="sheet-rule" /><div className="sheet-rule short" /></div>
      </div>
      <div className="identity-tools">
        <span><ClipboardList />{t('lesson')}</span>
        <span><BookOpen />{t('regulations')}</span>
        <span><FolderOpen />{t('development')}</span>
      </div>
    </aside>
    <div className="auth-content">
      <header className="auth-top"><Controls /></header>
      <main className="auth-main" id="main" tabIndex={-1}>{children}</main>
    </div>
  </div>
}
