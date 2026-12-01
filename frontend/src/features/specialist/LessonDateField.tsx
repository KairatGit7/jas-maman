import { CalendarDays } from 'lucide-react'
import { useId, useRef } from 'react'
import { useText } from '../../i18n/preferences'

export function formatLessonDate(value: string): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value)
  return match ? `${match[3]}.${match[2]}.${match[1]}` : value
}

// Keep incomplete or invalid dates in the editor while sending only ISO dates to the API.
export function parseLessonDate(value: string): string | null {
  if (!value) return ''
  const match = /^(\d{2})\.(\d{2})\.(\d{4})$/.exec(value)
  if (!match) return null
  const [, day, month, year] = match
  const date = new Date(0)
  date.setUTCFullYear(Number(year), Number(month) - 1, Number(day))
  if (Number(year) === 0 || date.getUTCDate() !== Number(day) ||
    date.getUTCMonth() + 1 !== Number(month) || date.getUTCFullYear() !== Number(year)) return null
  return `${year}-${month}-${day}`
}

export function LessonDateField({ value, onChange }: { value: string; onChange: (value: string) => void }) {
  const { t } = useText()
  const id = useId()
  const picker = useRef<HTMLInputElement>(null)
  const canPick = typeof HTMLInputElement.prototype.showPicker === 'function'
  return <div className="lesson-date-field">
    <label htmlFor={id}>{t('lessonDate')}</label>
    <div className="lesson-date-controls">
      <input id={id} type="text" placeholder={t('lessonDatePlaceholder')} maxLength={10}
        value={value} onChange={event => onChange(event.target.value)} required />
      {canPick && <>
        <input className="lesson-date-picker" ref={picker} type="date" tabIndex={-1} aria-hidden="true"
          min="0001-01-01" max="9999-12-31"
          value={parseLessonDate(value) ?? ''}
          onChange={event => onChange(formatLessonDate(event.target.value))} />
        <button className="icon-button" type="button" aria-label={t('lessonDatePicker')}
          onClick={() => picker.current?.showPicker()}><CalendarDays /></button>
      </>}
    </div>
  </div>
}
