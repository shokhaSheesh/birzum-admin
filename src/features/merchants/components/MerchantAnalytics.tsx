import { useMemo, useState } from 'react'
import { applicationsStore, handedAtOf } from '@/entities/applications/applications'
import { useHardAfterDays } from '@/entities/collections/collectionSettings'
import { paymentsStore } from '@/entities/collections/payments'
import { useFilialsOf } from '@/entities/merchants/filials'
import { funnelOf } from '@/entities/merchants/merchantAnalytics'
import type { Merchant } from '@/entities/merchants/merchants'
import { useI18n } from '@/shared/i18n/useI18n'
import { ALL_TIME, inRange } from '@/shared/lib/dates'
import { groupDigits } from '@/shared/lib/format'
import { boundsOf, bucketsOf, type Period } from '@/shared/lib/period'
import { BarList } from '@/shared/ui/charts/BarList'
import { LineChart } from '@/shared/ui/charts/LineChart'
import { PeriodFilter } from '@/shared/ui/PeriodFilter'
import { BreakdownTable, FunnelCard } from './MerchantFunnel'

const FIRST_DAY = new Date(2026, 8, 1)

/**
 * A merchant's analytics for a period: how many arizalar came in and how many of them paid. The
 * funnel and payment health, why the shop rejected, arizalar and started nasiyalar over time,
 * and the same funnel per filial. Arizalar are counted by the day they came in.
 */
export function MerchantAnalytics({ merchant }: { merchant: Merchant }) {
  const { t, tl } = useI18n()
  const [today] = useState(() => new Date())
  const [period, setPeriod] = useState<Period>(() => ({
    unit: 'all',
    anchor: new Date(),
    range: ALL_TIME,
  }))
  const hardDays = useHardAfterDays()
  const all = applicationsStore.useAll()
  const payments = paymentsStore.useAll()
  const filials = useFilialsOf(merchant.id)
  const bounds = boundsOf(period)

  const own = useMemo(
    () => all.filter((item) => item.merchantId === merchant.id),
    [all, merchant.id],
  )
  const inPeriod = own.filter((item) => inRange(item.createdAt, bounds))
  const funnel = funnelOf(inPeriod, payments, today, hardDays)

  const buckets = bucketsOf(period, FIRST_DAY, today)
  const line = (count: (from: Date, to: Date) => number) =>
    buckets.map((bucket) =>
      bucket.start > today || bucket.end <= FIRST_DAY
        ? null
        : count(bucket.start, new Date(bucket.end.getTime() - 1)),
    )
  const createdLine = line(
    (from, to) => own.filter((item) => inRange(item.createdAt, { from, to })).length,
  )
  const handedLine = line(
    (from, to) =>
      own.filter((item) => {
        const at = handedAtOf(item)
        return (
          (item.status === 'handed' || item.status === 'closed') && at && inRange(at, { from, to })
        )
      }).length,
  )

  const reasons = Object.entries(funnel.reasons)
    .filter(([, count]) => count > 0)
    .sort((a, b) => b[1] - a[1])
    .map(([reason, count]) => ({
      key: reason,
      label: t(`reject.reason.${reason}` as Parameters<typeof t>[0]),
      value: count,
      valueLabel: groupDigits(count),
    }))

  const byFilial = filials
    .map((filial) => ({
      key: filial.id,
      name: tl(filial.name),
      sub: tl(filial.address),
      funnel: funnelOf(
        inPeriod.filter((item) => item.filialId === filial.id),
        payments,
        today,
        hardDays,
      ),
    }))
    .filter((row) => row.funnel.applications > 0)
    .sort((a, b) => b.funnel.applications - a.funnel.applications)

  return (
    <div className="flex flex-col gap-6">
      <PeriodFilter value={period} onChange={setPeriod} />
      <div className="grid items-start gap-6 xl:grid-cols-[minmax(0,1fr)_380px]">
        <FunnelCard funnel={funnel} hardDays={hardDays} />
        <div className="flex flex-col gap-6">
          <section className="flex flex-col gap-4 rounded-card border border-line bg-canvas p-5">
            <h2 className="text-lg font-bold">{t('mfunnel.reasons')}</h2>
            <BarList items={reasons} empty={t('mfunnel.reasons.empty')} />
          </section>
        </div>
      </div>
      <section className="flex flex-col gap-4 rounded-card border border-line bg-canvas p-5">
        <h2 className="text-lg font-bold">{t('mfunnel.chart')}</h2>
        <LineChart
          label={t('mfunnel.chart')}
          buckets={buckets}
          now={today}
          format={groupDigits}
          series={[
            {
              key: 'created',
              label: t('mfunnel.step.applications'),
              color: 'var(--color-brand)',
              values: createdLine,
              area: true,
            },
            {
              key: 'handed',
              label: t('mfunnel.step.handed'),
              color: 'var(--color-success)',
              values: handedLine,
            },
          ]}
        />
      </section>
      <BreakdownTable
        title={t('mfunnel.byFilial')}
        firstColumn={t('merchant.filials')}
        rows={byFilial}
        empty={t('mfunnel.empty')}
      />
    </div>
  )
}
