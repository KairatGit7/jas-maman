import { X } from 'lucide-react'
import { useEffect, useId, useRef, type ReactNode } from 'react'
import { useText } from '../i18n/preferences'
import { HomeLink } from './HomeLink'

export function Dialog({ title, close, children, drawer = false, showHomeLink = false, className = '' }: {
  title: string; close: () => void; children: ReactNode; drawer?: boolean; showHomeLink?: boolean; className?: string
}) {
  const dialog = useRef<HTMLDialogElement>(null)
  const titleId = useId()
  const { t } = useText()
  useEffect(() => {
    const element = dialog.current!
    const owner = document.activeElement
    element.showModal()
    const previousOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => {
      element.close()
      document.body.style.overflow = previousOverflow
      if (owner instanceof HTMLElement && owner.isConnected) owner.focus()
    }
  }, [])
  return <dialog ref={dialog} className={['dialog', drawer && 'drawer', className].filter(Boolean).join(' ')} aria-labelledby={titleId}
    onCancel={event => { event.preventDefault(); close() }}
    onClick={event => { if (event.target === event.currentTarget) close() }}>
    <div className="dialog-inner">
      {showHomeLink && <HomeLink />}
      <header className="dialog-head"><h2 id={titleId}>{title}</h2>
        <button className="icon-button" type="button" aria-label={t('close')} onClick={close}><X /></button>
      </header>
      {children}
    </div>
  </dialog>
}
