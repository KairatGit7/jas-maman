import { AlertCircle, LoaderCircle } from 'lucide-react'
import { useText } from '../i18n/preferences'

export function Notice({ children, tone = 'error' }: { children: React.ReactNode; tone?: 'error' | 'success' }) {
  return <div className={`notice ${tone}`} role={tone === 'error' ? 'alert' : 'status'}>
    {tone === 'error' && <AlertCircle aria-hidden="true" />}<span>{children}</span>
  </div>
}
export function Loading() {
  const { t } = useText()
  return <div className="loading" role="status"><LoaderCircle aria-hidden="true" />{t('loading')}</div>
}
export function Retry({ message, retry }: { message: string; retry: () => void }) {
  const { t } = useText()
  return <div className="stack-sm"><Notice>{message}</Notice><button type="button" className="button secondary fit" onClick={retry}>{t('retry')}</button></div>
}
