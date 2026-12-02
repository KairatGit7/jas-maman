import { useText } from '../i18n/preferences'
import type { WorkStatus } from '../services/reviews'

export function SubmissionStatus({ status }: { status: WorkStatus }) {
  const { t } = useText()
  return <span className="submission-status" data-status={status}>{t(`submission_${status}`)}</span>
}
