import { GraduationCap } from 'lucide-react'
import { useText } from '../i18n/preferences'

export const SITE_NAME = 'METHOD SPACE'

export function Controls() {
  const { lang, setLang, t } = useText()
  return <div className="controls">
    <div className="segmented languages" role="group" aria-label={t('language')}>
      <button type="button" lang="kk" aria-label="Қазақша" aria-pressed={lang === 'kk'} onClick={() => setLang('kk')}>KZ</button>
      <button type="button" lang="ru" aria-label="Русский" aria-pressed={lang === 'ru'} onClick={() => setLang('ru')}>RU</button>
    </div>
  </div>
}

export function Brand({ markOnly = false }: { markOnly?: boolean }) {
  return <div className="brand"><span className="brand-mark"><GraduationCap aria-hidden="true" /></span>{!markOnly && <span>{SITE_NAME}</span>}</div>
}
