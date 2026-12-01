import { useText } from '../i18n/preferences'
import type { RequestRecord } from '../types/api'

export function RequestReply({ reply }: { reply: NonNullable<RequestRecord['reply']> }) {
  const { t, date } = useText()
  return <div className="request-reply">
    <strong>{t('requestReply')}</strong>
    <time dateTime={reply.createdAt}>{date(reply.createdAt, true)}</time>
    <p className="request-message">{reply.message}</p>
  </div>
}
