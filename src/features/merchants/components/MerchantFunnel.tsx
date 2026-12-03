import type { ReactNode } from 'react'
import { percentOf, type Funnel } from '@/entities/merchants/merchantAnalytics'
import { useI18n } from '@/shared/i18n/useI18n'
import { cn } from '@/shared/lib/cn'
import { formatSum, groupDigits } from '@/shared/lib/format'

const th = 'px-4 py-3 text-left text-xs font-semibold tracking-wide text-ink-muted uppercase'

/** The four ways a started nasiya can be doing, in the order of the bar. */
const HEALTH = [
  { key: 'onTime', bar: 'bg-success', dot: 'bg-success' },
  { key: 'late', bar: 'bg-warning', dot: 'bg-warning' },
  { key: 'hard', bar: 'bg-danger', dot: 'bg-danger' },
  { key: 'closed', bar: 'bg-brand', dot: 'bg-brand' },
] as const

/**
 * A merchant's arizalar as steps (came in → shop accepted → goods handed over → paid off) with
 * each step's share of the arizalar and of the step before, where the rest went, how the started
 * nasiyalar are being paid now, and the money.
 */
export function FunnelCard({ funnel, hardDays }: { funnel: Funnel; hardDays: number }) {
  const { t } = useI18n()
  const steps = [
    { key: 'applications', value: funnel.applications, of: funnel.applications },
    { key: 'accepted', value: funnel.accepted, of: funnel.applications },
    { key: 'handed', value: funnel.handed, of: funnel.accepted },
    { key: 'closed', value: funnel.closed, of: funnel.handed },
  ] as const
  const running = funnel.onTime + funnel.late + funnel.hard + funnel.closed

  return (
    <section className="flex flex-col gap-6 rounded-card border border-line bg-canvas p-5">
      <h2 className="text-lg font-bold">{t('mfunnel.title')}</h2>

      <ol className="flex flex-col gap-3">
        {steps.map((step, i) => (
          <li
            key={step.key}
            className="grid grid-cols-[180px_minmax(0,1fr)_120px] items-center gap-4"
          >
            <span className="text-sm font-medium">{t(`mfunnel.step.${step.key}`)}</span>
            <span className="h-7 overflow-hidden rounded-control bg-surface">
              <span
                className="block h-full rounded-control bg-brand/80"
                style={{ width: `${percentOf(step.value, funnel.applications)}%` }}
              />
            </span>
            <span className="flex flex-col items-end leading-tight">
              <span className="font-bold tabular-nums">{groupDigits(step.value)}</span>
              <span className="text-xs text-ink-muted tabular-nums">
                {i === 0
                  ? '100%'
                  : t('mfunnel.ofPrev', { share: String(percentOf(step.value, step.of)) })}
              </span>
            </span>
          </li>
        ))}
      </ol>

      <div className="flex flex-wrap gap-x-6 gap-y-2 border-t border-line pt-4 text-sm">
        {(['rejected', 'cancelled', 'returned', 'waiting'] as const).map((key) => (
          <span key={key} className="flex gap-1.5">
            <span className="text-ink-muted">{t(`mfunnel.lost.${key}`)}</span>
            <span className="font-semibold tabular-nums">{groupDigits(funnel[key])}</span>
            <span className="text-ink-muted tabular-nums">
              · {percentOf(funnel[key], funnel.applications)}%
            </span>
          </span>
        ))}
      </div>

      <div className="flex flex-col gap-3 border-t border-line pt-4">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h3 className="font-bold">{t('mfunnel.health')}</h3>
          <span className="text-sm text-ink-muted">
            {t('mfunnel.health.of', { count: groupDigits(running) })}
          </span>
        </div>
        {running > 0 && (
          <div className="flex h-3 gap-0.5 overflow-hidden rounded-full">
            {HEALTH.filter((item) => funnel[item.key] > 0).map((item) => (
              <span key={item.key} className={item.bar} style={{ flexGrow: funnel[item.key] }} />
            ))}
          </div>
        )}
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          {HEALTH.map((item) => (
            <div key={item.key} className="flex flex-col gap-0.5 rounded-control bg-surface p-3">
              <span className="flex items-center gap-2 text-sm text-ink-muted">
                <span className={cn('size-2.5 rounded-sm', item.dot)} />
                {t(`mfunnel.health.${item.key}`, { days: String(hardDays) })}
              </span>
              <span className="text-xl font-bold tabular-nums">
                {groupDigits(funnel[item.key])}
              </span>
              <span className="text-xs text-ink-muted tabular-nums">
                {percentOf(funnel[item.key], running)}%
              </span>
            </div>
          ))}
        </div>
      </div>

      <dl className="grid grid-cols-1 gap-3 border-t border-line pt-4 sm:grid-cols-3">
        {(
          [
            ['mfunnel.money.financed', formatSum(funnel.financed), undefined],
            [
              'mfunnel.money.collected',
              formatSum(funnel.collected),
              t('mfunnel.money.collectedShare', {
                share: String(percentOf(funnel.collected, funnel.financed)),
              }),
            ],
            ['mfunnel.money.overdue', formatSum(funnel.overdue), undefined],
          ] as const
        ).map(([label, value, hint]) => (
          <div key={label} className="flex flex-col gap-0.5">
            <dt className="text-sm text-ink-muted">{t(label)}</dt>
            <dd
              className={cn(
                'text-lg font-bold tabular-nums',
                label === 'mfunnel.money.overdue' && funnel.overdue > 0 && 'text-danger',
              )}
            >
              {value}
            </dd>
            {hint && <dd className="text-xs text-ink-muted">{hint}</dd>}
          </div>
        ))}
      </dl>
    </section>
  )
}

/** One row of a breakdown: a filial, a seller or a merchant, with its funnel. */
export type BreakdownRow = { key: string; name: ReactNode; sub?: string; funnel: Funnel }

/**
 * The funnel per filial or per seller, side by side: arizalar, how many the shop accepted, how
 * many started as a nasiya, and how those are being paid.
 */
export function BreakdownTable({
  title,
  firstColumn,
  rows,
  empty,
}: {
  title: string
  firstColumn: string
  rows: BreakdownRow[]
  empty: string
}) {
  const { t } = useI18n()
  return (
    <section className="flex flex-col rounded-card border border-line bg-canvas">
      <h2 className="px-5 pt-5 pb-3 text-lg font-bold">{title}</h2>
      {rows.length === 0 ? (
        <p className="px-5 pb-5 text-sm text-ink-muted">{empty}</p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[860px] border-t border-line">
            <thead>
              <tr className="border-b border-line">
                <th className={th}>{firstColumn}</th>
                <th className={`${th} text-right`}>{t('mfunnel.col.applications')}</th>
                <th className={`${th} text-right`}>{t('mfunnel.col.accepted')}</th>
                <th className={`${th} text-right`}>{t('mfunnel.col.handed')}</th>
                <th className={`${th} text-right`}>{t('mfunnel.col.onTime')}</th>
                <th className={`${th} text-right`}>{t('mfunnel.col.late')}</th>
                <th className={`${th} text-right`}>{t('mfunnel.col.hard')}</th>
                <th className={`${th} text-right`}>{t('mfunnel.col.closed')}</th>
              </tr>
            </thead>
            <tbody>
              {rows.map(({ key, name, sub, funnel }) => {
                const running = funnel.onTime + funnel.late + funnel.hard
                return (
                  <tr key={key} className="border-b border-line last:border-b-0">
                    <td className="px-4 py-3">
                      <div className="flex min-w-0 flex-col">
                        <span className="font-semibold">{name}</span>
                        {sub && <span className="text-sm text-ink-muted">{sub}</span>}
                      </div>
                    </td>
                    <td className="px-4 py-3 text-right font-semibold tabular-nums">
                      {groupDigits(funnel.applications)}
                    </td>
                    <Cell
                      value={funnel.accepted}
                      share={percentOf(funnel.accepted, funnel.applications)}
                    />
                    <Cell
                      value={funnel.handed}
                      share={percentOf(funnel.handed, funnel.applications)}
                    />
                    <Cell value={funnel.onTime} share={percentOf(funnel.onTime, running)} />
                    <Cell
                      value={funnel.late}
                      share={percentOf(funnel.late, running)}
                      tone="warning"
                    />
                    <Cell
                      value={funnel.hard}
                      share={percentOf(funnel.hard, running)}
                      tone="danger"
                    />
                    <Cell value={funnel.closed} share={percentOf(funnel.closed, funnel.handed)} />
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      )}
    </section>
  )
}

function Cell({
  value,
  share,
  tone,
}: {
  value: number
  share: number
  tone?: 'warning' | 'danger'
}) {
  return (
    <td className="px-4 py-3 text-right">
      <div className="flex flex-col items-end leading-tight">
        <span
          className={cn(
            'font-semibold tabular-nums',
            value > 0 && tone === 'warning' && 'text-warning',
            value > 0 && tone === 'danger' && 'text-danger',
          )}
        >
          {groupDigits(value)}
        </span>
        <span className="text-xs text-ink-muted tabular-nums">{share}%</span>
      </div>
    </td>
  )
}
