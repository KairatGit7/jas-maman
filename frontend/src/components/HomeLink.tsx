import { ArrowLeft } from 'lucide-react'
import { Link } from 'react-router'
import { useText } from '../i18n/preferences'

export function HomeLink() {
  const { t } = useText()
  return <div className="section-home">
    <Link className="button secondary fit" to="/dashboard">
      <ArrowLeft aria-hidden="true" />{t('home')}
    </Link>
  </div>
}
