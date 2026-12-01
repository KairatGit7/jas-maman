import { AlertCircle, Lightbulb, LoaderCircle } from 'lucide-react'
import { useState } from 'react'
import { useText } from '../i18n/preferences'

const teacherTips = [
  'teacherTipGoal', 'teacherTipWarmup', 'teacherTipCheck', 'teacherTipFeedback',
  'teacherTipReflection', 'teacherTipInstructions',
] as const

export function Notice({ children, tone = 'error' }: { children: React.ReactNode; tone?: 'error' | 'success' }) {
  return <div className={`notice ${tone}`} role={tone === 'error' ? 'alert' : 'status'}>
    {tone === 'error' && <AlertCircle aria-hidden="true" />}<span>{children}</span>
  </div>
}
export function TeacherLoadingTip() {
  const { t } = useText()
  const [tip] = useState(() => teacherTips[Math.floor(Math.random() * teacherTips.length)])
  return <div className="teacher-loading-tip">
    <span className="teacher-tip-icon"><Lightbulb aria-hidden="true" /></span>
    <div><strong>{t('teacherTip')}</strong><p>{t(tip)}</p></div>
  </div>
}

export function Loading({ showTip = false }: { showTip?: boolean }) {
  const { t } = useText()
  const status = <div className="loading" role="status"><LoaderCircle aria-hidden="true" />{t('loading')}</div>
  return showTip ? <div className="loading-screen">{status}<TeacherLoadingTip /></div> : status
}
export function Retry({ message, retry }: { message: string; retry: () => void }) {
  const { t } = useText()
  return <div className="stack-sm"><Notice>{message}</Notice><button type="button" className="button secondary fit" onClick={retry}>{t('retry')}</button></div>
}
