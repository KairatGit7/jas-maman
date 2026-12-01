import { useCallback, useState } from 'react'
import { Activity, BarChart3, ClipboardList, FilePlus2, UsersRound, UserRoundPlus } from 'lucide-react'
import { Area, AreaChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { Loading, Retry } from '../../components/Feedback'
import { useResource } from '../../hooks/useResource'
import { errorMessage, useText, type Message } from '../../i18n/preferences'
import { adminService } from '../../services/admin'
import type { Period, Statistics, TopUser } from '../../types/api'

const periods: Period[] = ['day', 'week', 'month']
const metrics = [
  ['totalSpecialists', 'allTime', UsersRound],
  ['newRegistrations', 'selectedPeriod', UserRoundPlus],
  ['totalRequests', 'allTime', ClipboardList],
  ['todayRequests', 'today', FilePlus2],
] as const

export function Overview({ statistics = false }: { statistics?: boolean }) {
  const { t, number } = useText()
  const [period, setPeriod] = useState<Period>('week')
  const fetchOverview = useCallback((signal: AbortSignal) =>
    Promise.all([adminService.statistics(period, signal), adminService.top(period, signal)]), [period])
  const result = useResource(fetchOverview)
  return <section id="statistics" tabIndex={-1} className="overview">
    <div className="overview-head">
      <div><h1>{t(statistics ? 'statistics' : 'overview')}</h1><p>{t(statistics ? 'statisticsHelp' : 'overviewHelp')}</p></div>
      <div className="segmented period" role="group" aria-label={t('period')}>
        {periods.map(value => <button type="button" key={value} aria-pressed={period === value}
          onClick={() => setPeriod(value)}>{t(value)}</button>)}
      </div>
    </div>
    {result.loading ? <div className="panel overview-loading"><Loading /></div> : null}
    {result.error ? <Retry message={t(errorMessage(result.error))} retry={result.refresh} /> : null}
    {result.data && <>
      {!statistics && <dl className="panel metrics">
        {metrics.map(([key, context, Icon]) => <div className="metric" key={key}>
          <dt><Icon aria-hidden="true" />{t(key)}</dt>
          <dd>{number(result.data![0][key])}</dd>
          <div className="metric-note">{t(context)}</div>
        </div>)}
      </dl>}
      <Trend points={result.data[0].points} />
      <Ranking rows={result.data[1]} />
    </>}
  </section>
}

function ChartHeading({ heading, subheading, kind }: { heading: Message; subheading: Message; kind: 'trend' | 'rank' }) {
  const { t } = useText()
  return <div className="chart-title">
    <span className="chart-icon">{kind === 'trend' ? <Activity /> : <BarChart3 />}</span>
    <div><h2>{t(heading)}</h2><p>{t(subheading)}</p></div>
  </div>
}

function Trend({ points }: { points: Statistics['points'] }) {
  const { t, date, number } = useText()
  return <section className="panel chart-panel" aria-label={t('requestTrend')}>
    <ChartHeading heading="requestTrend" subheading="dailyCount" kind="trend" />
    {!points.length ? <p className="empty">{t('noActivity')}</p> : <>
      <div className="chart-plot">
        <ResponsiveContainer width="100%" height="100%" minWidth={0} initialDimension={{ width: 420, height: 240 }}>
          <AreaChart data={points} margin={{ top: 10, right: 14, bottom: 2, left: 0 }} accessibilityLayer>
            <CartesianGrid vertical={false} stroke="var(--line)" strokeDasharray="3 5" />
            <XAxis dataKey="date" tickFormatter={value => date(String(value))} tickLine={false} axisLine={false}
              tickMargin={12} minTickGap={24} padding={points.length === 1 ? { left: 24, right: 24 } : undefined}
              tick={{ fill: 'var(--muted)', fontSize: 12 }} />
            <YAxis allowDecimals={false} width={36} tickLine={false} axisLine={false}
              tickFormatter={number} tick={{ fill: 'var(--muted)', fontSize: 12 }} />
            <Tooltip isAnimationActive={false} labelFormatter={value => date(String(value))}
              formatter={value => [number(Number(value)), t('requests')]}
              contentStyle={{ background: 'var(--surface)', border: '1px solid var(--line)', borderRadius: 6 }}
              labelStyle={{ color: 'var(--ink)' }} itemStyle={{ color: 'var(--ink)' }} />
            <Area dataKey="count" name={t('requests')} type="monotone" stroke="var(--accent)"
              strokeWidth={2.5} fill="var(--accent-soft)" isAnimationActive={false}
              dot={points.length < 9 ? { r: 3, fill: 'var(--surface)', stroke: 'var(--accent)' } : false}
              activeDot={{ r: 5 }} />
          </AreaChart>
        </ResponsiveContainer>
      </div>
      <ul className="sr-only" aria-label={t('dailyCount')}>{points.map(point =>
        <li key={point.date}>{date(point.date)} — {t('requestCount', { count: number(point.count) })}</li>)}</ul>
    </>}
  </section>
}

function Ranking({ rows }: { rows: TopUser[] }) {
  const { t, number } = useText()
  const top = rows.slice(0, 3)
  const max = Math.max(...top.map(row => row.requestCount), 1)
  return <section className="panel chart-panel" aria-label={t('rating')}>
    <ChartHeading heading="rating" subheading="ratingHelp" kind="rank" />
    {top.length === 0 ? <p className="empty">{t('noActivity')}</p> :
      <ol className="rating-list">{top.map((row, index) => <li key={row.id}>
        <span className="rank">{String(index + 1).padStart(2, '0')}</span>
        <span className="rating-name">{row.displayName}</span>
        <span className="bar-track" aria-hidden="true"><span className="bar-fill" style={{ width: `${100 * row.requestCount / max}%` }} /></span>
        <span className="rating-count" aria-label={t('requestCount', { count: number(row.requestCount) })}>{number(row.requestCount)}</span>
      </li>)}</ol>}
  </section>
}
