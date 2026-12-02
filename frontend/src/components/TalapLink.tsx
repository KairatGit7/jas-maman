import { ExternalLink, GraduationCap } from 'lucide-react'
import { useText } from '../i18n/preferences'

const registry = 'https://talap.edu.kz/reestr-obrazovatelnyh-programm-tehnicheskogo-i-professionalnogo-poslesrednego-obrazovaniya/'

export function TalapLink() {
  const { t } = useText()
  return <a href={registry} target="_blank" rel="noopener noreferrer" data-tone="rose">
    <span className="quick-link-icon"><GraduationCap aria-hidden="true" /></span>
    <ExternalLink className="quick-link-arrow" aria-hidden="true" />
    <strong>{t('talapProgram')}</strong>
    <span>{t('talapRegistry')}</span>
  </a>
}
