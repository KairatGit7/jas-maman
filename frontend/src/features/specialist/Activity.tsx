import { useId } from 'react'
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { useResource } from '../../hooks/useResource'
import { useText } from '../../i18n/preferences'
import { trackActivity, workspaceService } from '../../services/workspace'
import { ActivityReaction } from './ActivityReaction'
import { ResourceFeedback } from './shared'

const levels = [
  { minimum: 0, title: 'activityStarting', tip: 'activityStartingTip', reaction: 'sprout' },
  { minimum: 6, title: 'activityWarming', tip: 'activityWarmingTip', reaction: 'reader' },
  { minimum: 15, title: 'activitySteady', tip: 'activitySteadyTip', reaction: 'maker' },
  { minimum: 30, title: 'activityStrong', tip: 'activityStrongTip', reaction: 'cheer' },
  { minimum: 50, title: 'activityLeading', tip: 'activityLeadingTip', reaction: 'star' },
] as const

export function ActivityMotivation({ score, showScore = false }: { score: number; showScore?: boolean }) {
  const { t, number } = useText()
  const progressId = useId()
  const index = levels.findIndex((_, i) => score < (levels[i + 1]?.minimum ?? Infinity))
  const { minimum, title, tip, reaction } = levels[index]
  const next = levels[index + 1]
  return <div className="activity-mood" data-level={index}>
    <div className="activity-reaction-feature">
      <div className="activity-reaction-portrait" key={reaction}><ActivityReaction reaction={reaction} /></div>
      <div className="activity-reaction-copy">
        {showScore && <strong className="activity-rating-score">{t('activityScore', { points: number(score) })}</strong>}
        <h3>{t(title)}</h3>
        <p>{t(tip)}</p>
        {next ? <div className="activity-progress">
          <label htmlFor={progressId}>{t('activityRemaining', { points: number(next.minimum - score) })}</label>
          <progress id={progressId} value={score - minimum} max={next.minimum - minimum} />
        </div> : <p className="activity-top-level">{t('activityMax')}</p>}
      </div>
    </div>
    <ol className="activity-rating-scale" aria-label={t('activityEngagement')}>
      {levels.map((level, i) => <li key={level.minimum} aria-current={i === index ? 'step' : undefined}>
        <ActivityReaction reaction={level.reaction} />
        <span className="activity-rating-threshold" aria-hidden="true">{number(level.minimum)}</span>
        <span className="sr-only">{t(level.title)} · {t('activityScore', { points: number(level.minimum) })}</span>
      </li>)}
    </ol>
  </div>
}

async function loadPersonalActivity(signal: AbortSignal) {
  await trackActivity('visit', 'personal')
  return workspaceService.activity(signal)
}

export function PersonalActivity() {
  const { t, date, number } = useText()
  const resource = useResource(loadPersonalActivity)
  const data = resource.data
  const formatDay = (value: string) => date(value)

  return <section className="panel workspace-panel personal-activity" aria-labelledby="personal-activity-title">
    <div className="workspace-section-heading">
      <h2 id="personal-activity-title">{t('personalActivity')}</h2><span>{t('activityWindow')}</span>
    </div>
    <ResourceFeedback resource={resource} />
    {data && (data.actions === 0 ? <p className="empty">{t('activityEmpty')}</p> :
      <div className="activity-layout">
        <div className="activity-chart">
          <dl className="activity-metrics">
            <div><dt>{t('activityPoints')}</dt><dd>{number(data.score)}</dd></div>
            <div><dt>{t('activityActions')}</dt><dd>{number(data.actions)}</dd></div>
            <div><dt>{t('activityDays')}</dt><dd>{number(data.activeDays)}</dd></div>
          </dl>
          <ResponsiveContainer width="100%" height={214}>
            <BarChart data={data.days} margin={{ top: 10, right: 4, bottom: 0, left: 0 }}>
              <CartesianGrid vertical={false} stroke="var(--line)" />
              <XAxis dataKey="date" tickFormatter={formatDay} minTickGap={8} tickLine={false} tickMargin={8} />
              <YAxis allowDecimals={false} width={35} axisLine={false} tickLine={false} />
              <Tooltip labelFormatter={value => formatDay(String(value))} formatter={value => [number(Number(value)), t('activityPoints')]}
                cursor={{ fill: 'var(--subtle)' }} />
              <Bar name={t('activityPoints')} dataKey="points" fill="var(--accent)" radius={[5, 5, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </div>
        <ActivityMotivation score={data.score} />
      </div>)}
  </section>
}
