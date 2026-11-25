import { GraduationCap, Moon, Sun } from 'lucide-react'
import { useText } from '../i18n/preferences'

export function Controls() {
  const { lang, theme, setLang, setTheme, t } = useText()
  const next = theme === 'light' ? 'dark' : 'light'
  return <div className="controls">
    <div className="segmented languages" role="group" aria-label={t('language')}>
      <button type="button" lang="kk" aria-label="Қазақша" aria-pressed={lang === 'kk'} onClick={() => setLang('kk')}>KZ</button>
      <button type="button" lang="ru" aria-label="Русский" aria-pressed={lang === 'ru'} onClick={() => setLang('ru')}>RU</button>
    </div>
    <button type="button" className="icon-button theme-control" title={t(next)} aria-label={t(next)} onClick={() => setTheme(next)}>
      {theme === 'light' ? <Moon /> : <Sun />}
    </button>
  </div>
}

export function Brand({ markOnly = false }: { markOnly?: boolean }) {
  return <div className="brand"><span className="brand-mark"><GraduationCap aria-hidden="true" /></span>{!markOnly && <span>Жас маман</span>}</div>
}
