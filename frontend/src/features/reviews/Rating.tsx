import { BarChart3 } from 'lucide-react'
import { Bar, BarChart, CartesianGrid, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { useResource } from '../../hooks/useResource'
import { useText } from '../../i18n/preferences'
import { reviewService, type RatedSpecialist } from '../../services/reviews'
import { ResourceFeedback } from '../specialist/shared'

export function Rating({ rows, rank, personal = false }: { rows: RatedSpecialist[]; rank?: number | null; personal?: boolean }) {
  const { t, number } = useText()
  return <section className="panel chart-panel" aria-label={t('rating')}>
    <div className="chart-title">
      <span className="chart-icon"><BarChart3 aria-hidden="true" /></span>
      <div><h2>{t('rating')}</h2><p>{t(personal ? 'myRatingHelp' : 'ratingHelp')}</p>
        {rank != null && <strong>{t('workRank', { count: number(rank) })}</strong>}</div>
    </div>
    <div className="rating-scroll" tabIndex={!personal && rows.length ? 0 : undefined}
      role={!personal && rows.length ? 'group' : undefined} aria-label={!personal && rows.length ? t('rating') : undefined}>
      <div className="chart-plot" style={personal ? undefined : { minWidth: Math.max(0, rows.length * 128 + 48) }}>
      <ResponsiveContainer width="100%" height="100%" minWidth={0}
        initialDimension={{ width: 420, height: 240 }}>
        <BarChart data={rows} margin={{ top: 8, right: 8, bottom: 4, left: 0 }} accessibilityLayer>
          <CartesianGrid vertical={false} stroke="var(--line)" />
          <XAxis dataKey="name" tick={{ fill: 'var(--muted)', fontSize: 12 }} tickLine={false} interval={0}
            tickFormatter={(value: string) => value.length > 18 ? value.slice(0, 17) + '…' : value} />
          <YAxis allowDecimals={false} domain={[0, (max: number) => Math.max(max, 1)]} width={32} tickLine={false}
            tick={{ fill: 'var(--muted)', fontSize: 12 }} />
          <Tooltip formatter={value => number(Number(value))} cursor={{ fill: 'var(--subtle)' }} />
          <Legend />
          <Bar dataKey="lesson" stackId="score" name={t('lesson')} fill="var(--accent)" maxBarSize={54} isAnimationActive={false} />
          <Bar dataKey="development" stackId="score" name={t('development')} fill="#7472a7" maxBarSize={54} isAnimationActive={false} />
        </BarChart>
      </ResponsiveContainer></div>
    </div>
    {rows.length ? (personal ? <p className="sr-only">
      {t('lesson')} {number(rows[0].lesson)} · {t('development')} {number(rows[0].development)}
    </p> : <div className="rating-scroll"><table className="rating-table" aria-label={t('rating')}>
      <thead><tr><th scope="col">{t('fullName')}</th><th scope="col">{t('lesson')}</th>
        <th scope="col">{t('development')}</th><th scope="col">{t('activityPoints')}</th></tr></thead>
      <tbody>{rows.map(row => <tr key={row.id}>
        <th scope="row">{row.name}</th><td>{number(row.lesson)}</td><td>{number(row.development)}</td>
        <td>{number(row.lesson + row.development)}</td>
      </tr>)}</tbody>
    </table></div>) : <p className="empty">{t('noUsers')}</p>}
  </section>
}

export function MyRating() {
  const { t } = useText()
  const result = useResource(reviewService.myRating)
  return <>
    <ResourceFeedback resource={result} />
    {result.data && <Rating rows={[{ id: 'mine', name: t('myRating'), ...result.data }]}
      rank={result.data.rank} personal />}
  </>
}
