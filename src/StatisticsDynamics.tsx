import type { StudyStatisticsBucket, StudyStatisticsReport } from './api'
import CatalogSelect from './CatalogSelect'
import { statisticsMetrics as metrics } from './statisticsSettings'
import type { StatisticsChartSettings } from './statisticsSettings'

type Grouping = StatisticsChartSettings['grouping']
const shortDate = new Intl.DateTimeFormat('ru-RU', { day: 'numeric', month: 'short', timeZone: 'UTC' })
const fullDate = new Intl.DateTimeFormat('ru-RU', { dateStyle: 'medium', timeZone: 'UTC' })

function dateLabel(date: string, grouping: Grouping, formatter: Intl.DateTimeFormat) {
  const start = new Date(`${date}T00:00:00Z`)
  if (grouping === 'days') return formatter.format(start)
  const end = new Date(start)
  end.setUTCDate(end.getUTCDate() + 6)
  return formatter.formatRange(start, end)
}

function closestPeriod(series: StudyStatisticsBucket[], pageSize: number, periodEnd: string) {
  if (!periodEnd) return 0

  const saved = Date.parse(periodEnd)
  let closest = 0
  let bestDistance = Infinity
  for (let page = 0, end = series.length - 1; end >= 0; page++, end -= pageSize) {
    const distance = Math.abs(Date.parse(series[end].date) - saved)
    if (distance >= bestDistance) break
    bestDistance = distance
    closest = page
  }
  return closest
}

interface Props {
  dynamics: StudyStatisticsReport['dynamics']
  settings: StatisticsChartSettings
  compact: boolean
  onChange: (patch: Partial<StatisticsChartSettings>) => void
}

export default function StatisticsDynamics({ dynamics, settings, compact, onChange }: Props) {
  const { grouping, metric, periodEnd } = settings
  const pageSize = compact ? (grouping === 'days' ? 6 : 4) : 14
  const series = dynamics[grouping]
  const last = Math.max(0, Math.ceil(series.length / pageSize) - 1)
  const current = closestPeriod(series, pageSize, periodEnd)
  const end = series.length - current * pageSize
  const visible = series.slice(Math.max(0, end - pageSize), end)
  const maximum = Math.max(1, ...visible.map((bucket) => bucket[metric]))
  const metricName = metrics.find(({ value }) => value === metric)?.label

  function groupBy(value: Grouping) {
    onChange({ grouping: value, periodEnd: '' })
  }

  function changePeriod(page: number) {
    onChange({ periodEnd: page === 0 ? '' : series[series.length - 1 - page * pageSize].date })
  }

  return (
    <section className="statistics-section" aria-labelledby="statistics-dynamics-title">
      <div className="statistics-section-header">
        <h2 id="statistics-dynamics-title">Динамика</h2>
        <div className="statistics-chart-controls">
          <div className="segmented" role="group" aria-label="Группировка динамики">
            <button type="button" aria-pressed={grouping === 'days'} onClick={() => groupBy('days')}>По дням</button>
            <button type="button" aria-pressed={grouping === 'weeks'} onClick={() => groupBy('weeks')}>По неделям</button>
          </div>
          <CatalogSelect label="Показатель" value={metric} options={metrics} onChange={(metric) => onChange({ metric })} />
        </div>
      </div>
      <div className="statistics-chart-scroll" tabIndex={0} role="region" aria-label={`График · ${metricName}`}>
        <ol className="statistics-chart">
          {visible.map((bucket) => (
            <li key={bucket.date} title={`${dateLabel(bucket.date, grouping, fullDate)} · ${bucket[metric]}`}>
              <span className="statistics-chart-bar-area">
                <span className="statistics-chart-bar" aria-hidden="true" style={{ height: `${100 * bucket[metric] / maximum}%` }} />
                <strong>{bucket[metric].toLocaleString('ru-RU')}</strong>
              </span>
              <time dateTime={bucket.date}>{dateLabel(bucket.date, grouping, shortDate)}</time>
            </li>
          ))}
        </ol>
      </div>
      {last > 0 && (
        <nav className="catalog-pages statistics-chart-pages" aria-label="Периоды графика">
          <button type="button" className="secondary-button" disabled={current === last} onClick={() => changePeriod(current + 1)}>Раньше</button>
          <span>{shortDate.format(new Date(`${visible[0].date}T00:00:00Z`))} — {dateLabel(visible[visible.length - 1].date, grouping, shortDate)}</span>
          <button type="button" className="secondary-button" disabled={current === 0} onClick={() => changePeriod(current - 1)}>Позже</button>
        </nav>
      )}
      <details className="statistics-details">
        <summary>Все показатели на графике</summary>
        {compact ? (
          <div className="statistics-compact-rows">
            {visible.map((bucket) => (
              <section key={bucket.date}>
                <h3><time dateTime={bucket.date}>{dateLabel(bucket.date, grouping, fullDate)}</time></h3>
                <dl className="statistics-compact-metrics">
                  {metrics.map(({ value, label }) => (
                    <div key={value}><dt>{label}</dt><dd>{bucket[value].toLocaleString('ru-RU')}</dd></div>
                  ))}
                </dl>
              </section>
            ))}
          </div>
        ) : (
          <div className="catalog-table-scroll statistics-series-table" tabIndex={0} role="region" aria-label="Показатели динамики">
            <table className="catalog-table">
              <thead><tr>
                <th scope="col">{grouping === 'days' ? 'День' : 'Неделя'}</th>
                {metrics.map(({ value, label }) => <th scope="col" key={value}>{label}</th>)}
              </tr></thead>
              <tbody>{visible.map((bucket) => (
                <tr key={bucket.date}>
                  <th scope="row"><time dateTime={bucket.date}>{dateLabel(bucket.date, grouping, fullDate)}</time></th>
                  {metrics.map(({ value }) => <td key={value}>{bucket[value].toLocaleString('ru-RU')}</td>)}
                </tr>
              ))}</tbody>
            </table>
          </div>
        )}
      </details>
    </section>
  )
}
