import { LogOut } from 'lucide-react'
import { useRef, useState } from 'react'
import { useSession } from '../features/auth/session'
import { errorMessage, useText, type Message } from '../i18n/preferences'
import { Notice } from './Feedback'

export function Logout({ compact = false, nav = false }: { compact?: boolean; nav?: boolean }) {
  const { logout } = useSession()
  const { t } = useText()
  const lock = useRef(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<Message>()
  return <>
    <button className={nav ? 'nav-link logout' : 'button secondary'} type="button" disabled={busy}
      onClick={() => {
        if (lock.current) return
        setError(undefined); lock.current = true; setBusy(true)
        void logout().catch(cause => setError(errorMessage(cause))).finally(() => { lock.current = false; setBusy(false) })
      }} title={t('logout')} aria-label={t('logout')}>
      <LogOut />{!compact && <span>{t(busy ? 'loading' : 'logout')}</span>}
    </button>
    {error && <Notice>{t(error)}</Notice>}
  </>
}
