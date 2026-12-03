import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { applicationsStore } from '@/entities/applications/applications'
import { useHardAfterDays } from '@/entities/collections/collectionSettings'
import { paymentsStore } from '@/entities/collections/payments'
import { funnelOf, percentOf, type Funnel } from '@/entities/merchants/merchantAnalytics'
import { merchantsStore } from '@/entities/merchants/merchants'
import { MerchantLogo } from '@/entities/merchants/ui/MerchantLogo'
import { merchantPath } from '@/shared/config/routes'
import { useI18n } from '@/shared/i18n/useI18n'
import { cn } from '@/shared/lib/cn'
import { ALL_TIME, inRange } from '@/shared/lib/dates'
import { formatSum, groupDigits } from '@/shared/lib/format'
import { boundsOf, type Period } from '@/shared/lib/period'
import { usePagination } from '@/shared/lib/usePagination'
import { EmptyState } from '@/shared/ui/EmptyState'
import { PageHeader } from '@/shared/ui/PageHeader'
import { Pagination } from '@/shared/ui/Pagination'
import { PeriodFilter } from '@/shared/ui/PeriodFilter'
import { SearchField } from '@/shared/ui/SearchField'
import { SortableTh, type SortDirection } from '@/shared/ui/SortableTh'
import { StatCard } from '@/shared/ui/StatCard'
import { FunnelCard } from '../components/MerchantFunnel'

const COLUMNS = [
  'applications',
  'accepted',
  'handed',
  'financed',
  'onTime',
  'late',
  'hard',
  'closed',
] as const
type Column = (typeof COLUMNS)[number]

/** What a column sorts by: shares for the rates, counts and sums for the rest. */
const valueOf = (funnel: Funnel, column: Column) => {
  const running = funnel.onTime + funnel.late + funnel.hard
  switch (column) {
    case 'accepted':
      return percentOf(funnel.accepted, funnel.applications)
    case 'onTime':
      return percentOf(funnel.onTime, running)
    case 'hard':
      return percentOf(funnel.hard, running)
    default:
      return funnel[column]
  }
}

/**
 * Every merchant side by side for a period: how many arizalar came in, how many the shop
 * accepted, how many started as a nasiya, and how those are being paid, with the totals on top.
 * A row opens the merchant's own analytics.
 */
export function MerchantAnalyticsPage() {
  const { t } = useI18n()
  const navigate = useNavigate()
  const [today] = useState(() => new Date())
  const [period, setPeriod] = useState<Period>(() => ({
    unit: 'all',
    anchor: new Date(),
    range: ALL_TIME,
  }))
  const [query, setQuery] = useState('')
  const [sort, setSort] = useState<{ by: Column; direction: SortDirection }>({
    by: 'applications',
    direction: 'desc',
  })
  const hardDays = useHardAfterDays()
  const merchants = merchantsStore.useAll()
  const applications = applicationsStore.useAll()
  const payments = paymentsStore.useAll()
  const bounds = boundsOf(period)
  const inPeriod = applications.filter((item) => inRange(item.createdAt, bounds))

  const total = funnelOf(inPeriod, payments, today, hardDays)
  const needle = query.trim().toLowerCase()
  const rows = merchants
    .filter((merchant) => !needle || merchant.name.toLowerCase().includes(needle))
    .map((merchant) => ({
      merchant,
      funnel: funnelOf(
        inPeriod.filter((item) => item.merchantId === merchant.id),
        payments,
        today,
        hardDays,
      ),
    }))
    .sort((a, b) => {
      const diff = valueOf(a.funnel, sort.by) - valueOf(b.funnel, sort.by)
      return (
        (sort.direction === 'asc' ? diff : -diff) || a.merchant.name.localeCompare(b.merchant.name)
      )
    })
  const pager = usePagination(rows, JSON.stringify([query, sort, period]))
  const running = total.onTime + total.late + total.hard

  return (
    <div className="mx-auto flex w-full max-w-page flex-col gap-6 px-4 py-8 lg:px-8">
      <PageHeader title={t('nav.merchantAnalytics')} />
      <PeriodFilter value={period} onChange={setPeriod} />

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard
          label={t('mfunnel.step.applications')}
          value={groupDigits(total.applications)}
          hint={t('mfunnel.stat.accepted', {
            share: String(percentOf(total.accepted, total.applications)),
          })}
        />
        <StatCard
          label={t('mfunnel.step.handed')}
          value={groupDigits(total.handed)}
          hint={formatSum(total.financed)}
        />
        <StatCard
          label={t('mfunnel.stat.onTime')}
          value={`${percentOf(total.onTime, running)}%`}
          hint={t('mfunnel.stat.running', { count: groupDigits(running) })}
        />
        <StatCard
          label={t('mfunnel.health.hard', { days: String(hardDays) })}
          value={`${percentOf(total.hard, running)}%`}
          hint={formatSum(total.overdue)}
        />
      </div>

      <section className="flex flex-col rounded-card border border-line bg-canvas">
        <div className="flex flex-wrap items-center gap-3 p-4">
          <div className="min-w-56 flex-1">
            <SearchField
              label={t('mfunnel.search')}
              placeholder={t('mfunnel.search')}
              value={query}
              onChange={setQuery}
            />
          </div>
        </div>
        {rows.length === 0 ? (
          <EmptyState title={t('mfunnel.empty')} />
        ) : (
          <>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[1080px] border-t border-line">
                <thead>
                  <tr className="border-b border-line">
                    <th className="px-4 py-3 text-left text-xs font-semibold tracking-wide text-ink-muted uppercase">
                      {t('products.col.merchant')}
                    </th>
                    {COLUMNS.map((column) => (
                      <SortableTh
                        key={column}
                        label={t(`mfunnel.col.${column}`)}
                        column={column}
                        sort={sort}
                        onSort={setSort}
                        align="right"
                      />
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {pager.rows.map(({ merchant, funnel }) => {
                    const run = funnel.onTime + funnel.late + funnel.hard
                    const cells: [Column, string, string | undefined][] = [
                      ['applications', groupDigits(funnel.applications), undefined],
                      [
                        'accepted',
                        groupDigits(funnel.accepted),
                        `${percentOf(funnel.accepted, funnel.applications)}%`,
                      ],
                      [
                        'handed',
                        groupDigits(funnel.handed),
                        `${percentOf(funnel.handed, funnel.applications)}%`,
                      ],
                      ['financed', formatSum(funnel.financed), undefined],
                      ['onTime', groupDigits(funnel.onTime), `${percentOf(funnel.onTime, run)}%`],
                      ['late', groupDigits(funnel.late), `${percentOf(funnel.late, run)}%`],
                      ['hard', groupDigits(funnel.hard), `${percentOf(funnel.hard, run)}%`],
                      [
                        'closed',
                        groupDigits(funnel.closed),
                        `${percentOf(funnel.closed, funnel.handed)}%`,
                      ],
                    ]
                    return (
                      <tr
                        key={merchant.id}
                        onClick={() => navigate(`${merchantPath(merchant.id)}?view=analytics`)}
                        className="cursor-pointer border-b border-line last:border-b-0 hover:bg-surface/60"
                      >
                        <td className="px-4 py-3">
                          <div className="flex items-center gap-3">
                            <MerchantLogo merchant={merchant} />
                            <span className="font-semibold">{merchant.name}</span>
                          </div>
                        </td>
                        {cells.map(([column, value, share]) => (
                          <td key={column} className="px-4 py-3 text-right">
                            <div className="flex flex-col items-end leading-tight">
                              <span
                                className={cn(
                                  'font-semibold whitespace-nowrap tabular-nums',
                                  column === 'late' && funnel.late > 0 && 'text-warning',
                                  column === 'hard' && funnel.hard > 0 && 'text-danger',
                                )}
                              >
                                {value}
                              </span>
                              {share && (
                                <span className="text-xs text-ink-muted tabular-nums">{share}</span>
                              )}
                            </div>
                          </td>
                        ))}
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
            <Pagination pager={pager} />
          </>
        )}
      </section>

      <FunnelCard funnel={total} hardDays={hardDays} />
    </div>
  )
}
