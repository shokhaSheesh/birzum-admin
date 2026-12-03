import { ArrowRight, MapPin, UserRound } from 'lucide-react'
import type { ReactNode } from 'react'
import { DEBT_TONES, HARD_TONES, stageOf, type DebtCase } from '@/entities/collections/debtCases'
import { useI18n } from '@/shared/i18n/useI18n'
import { cn } from '@/shared/lib/cn'
import { formatDateTime } from '@/shared/lib/format'
import { Button } from '@/shared/ui/Button'
import { StatusBadge } from '@/shared/ui/StatusBadge'
import type { NextCallState } from '../lib/rows'
import { VisitLog } from './VisitLog'

/**
 * The parts of a debt's file page that Birzum's nasiya and a brand's loan share: the stage and
 * status badges, the visits, the merged history, and the Hard side cards.
 */

const card = 'flex flex-col gap-4 rounded-card border border-line bg-canvas p-5'

function CardHead({ title, action }: { title: string; action?: ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-3">
      <h2 className="text-lg font-bold">{title}</h2>
      {action}
    </div>
  )
}

/** The stage (Soft or Hard) and the status in that stage. */
export function StageBadges({ file }: { file: DebtCase }) {
  const { t } = useI18n()
  const hard = stageOf(file) === 'hard'
  const hardStatus = file.hardStatus ?? 'handed'
  return (
    <>
      <StatusBadge tone={hard ? 'danger' : 'neutral'}>
        {t(hard ? 'hard.stage.hard' : 'hard.stage.soft')}
      </StatusBadge>
      {hard ? (
        <StatusBadge tone={HARD_TONES[hardStatus]}>{t(`hard.status.${hardStatus}`)}</StatusBadge>
      ) : (
        <StatusBadge tone={DEBT_TONES[file.status]}>{t(`debts.status.${file.status}`)}</StatusBadge>
      )}
    </>
  )
}

/** The field visits, newest first; shown in Hard, or once there has been a visit. */
export function VisitsCard({ file }: { file: DebtCase }) {
  const { t } = useI18n()
  const visits = [...(file.visits ?? [])].reverse()
  if (stageOf(file) !== 'hard' && visits.length === 0) return null
  return (
    <section className="flex flex-col rounded-card border border-line bg-canvas">
      <div className="flex items-center justify-between gap-3 px-5 pt-5">
        <h2 className="text-lg font-bold">{t('hard.visits')}</h2>
        <span className="text-sm text-ink-muted">{visits.length}</span>
      </div>
      <VisitLog visits={visits} />
    </section>
  )
}

/** One line of the file's history: a Soft status, a move between stages, or a Hard status. */
type HistoryLine = {
  at: Date
  by: string
  kind: 'soft' | 'stage' | 'hard'
  from?: string
  to: string
  comment?: string
}

/** Every change of the file, newest first, with the keys of what it moved from and to. */
function historyOf(file: DebtCase): HistoryLine[] {
  return [
    ...file.history.map((entry) => ({
      at: entry.at,
      by: entry.by,
      kind: 'soft' as const,
      from: entry.from && `debts.status.${entry.from}`,
      to: `debts.status.${entry.to}`,
      comment: entry.comment,
    })),
    ...(file.stageChanges ?? []).map((entry) => ({
      at: entry.at,
      by: entry.by,
      kind: 'stage' as const,
      from: `hard.stage.${entry.to === 'hard' ? 'soft' : 'hard'}`,
      to: `hard.stage.${entry.to}`,
      comment:
        entry.reason ??
        (entry.auto && entry.to === 'hard' && entry.days ? `auto:${entry.days}` : undefined),
    })),
    ...(file.hardHistory ?? []).map((entry) => ({
      at: entry.at,
      by: entry.by,
      kind: 'hard' as const,
      from: entry.from && `hard.status.${entry.from}`,
      to: `hard.status.${entry.to}`,
      comment: entry.comment,
    })),
  ].sort((a, b) => b.at.getTime() - a.at.getTime())
}

/** The file's whole history: Soft statuses, stage moves and Hard statuses in one timeline. */
export function HistoryCard({ file }: { file: DebtCase }) {
  const { t } = useI18n()
  return (
    <section className={card}>
      <CardHead title={t('debts.history')} />
      <ol className="flex flex-col">
        {historyOf(file).map((entry, i) => (
          <li key={i} className="flex gap-3 pb-4 last:pb-0">
            <span
              className={cn(
                'mt-1.5 size-2 shrink-0 rounded-full',
                entry.kind === 'stage'
                  ? 'bg-danger'
                  : entry.kind === 'hard'
                    ? 'bg-brand'
                    : 'bg-ink-subtle',
              )}
            />
            <div className="flex min-w-0 flex-col gap-0.5">
              <p className="flex flex-wrap items-center gap-1.5 text-sm font-semibold">
                {entry.kind !== 'soft' && (
                  <span className="text-xs font-semibold text-ink-muted uppercase">
                    {t(entry.kind === 'stage' ? 'hard.history.stage' : 'hard.stage.hard')}
                  </span>
                )}
                {entry.from && (
                  <>
                    <span className="text-ink-muted">{t(entry.from as never)}</span>
                    <ArrowRight size={14} className="text-ink-subtle" />
                  </>
                )}
                <span>{t(entry.to as never)}</span>
              </p>
              {entry.comment && (
                <p className="text-sm">
                  {entry.comment.startsWith('auto:')
                    ? t('hard.history.auto', { days: entry.comment.slice(5) })
                    : entry.comment}
                </p>
              )}
              <p className="text-sm text-ink-muted">
                {formatDateTime(entry.at)} · {entry.by}
              </p>
            </div>
          </li>
        ))}
      </ol>
    </section>
  )
}

/** Hard collection's side cards: the field collector and the next visit. */
export function HardSideCards({
  file,
  collectorName,
  nextVisitState,
  onCollector,
  onNextVisit,
}: {
  file: DebtCase
  collectorName?: string
  nextVisitState: NextCallState
  onCollector: () => void
  onNextVisit: () => void
}) {
  const { t } = useI18n()
  if (stageOf(file) !== 'hard') return null
  const closed = file.status === 'closed'
  return (
    <>
      <section className={card}>
        <CardHead
          title={t('hard.collector')}
          action={
            !closed && (
              <Button size="sm" variant="ghost" onClick={onCollector}>
                {t('common.change')}
              </Button>
            )
          }
        />
        <p className="flex items-center gap-2 text-sm font-medium">
          <UserRound size={18} className="text-ink-subtle" />
          {collectorName ?? <span className="text-warning">{t('hard.collector.none')}</span>}
        </p>
      </section>

      {!closed && (
        <section className={card}>
          <CardHead
            title={t('hard.nextVisit')}
            action={
              <Button size="sm" variant="ghost" onClick={onNextVisit}>
                {file.nextVisit ? t('common.change') : t('debts.next.set')}
              </Button>
            }
          />
          {file.nextVisit ? (
            <div className="flex flex-col gap-1">
              <p
                className={cn(
                  'flex items-center gap-2 text-sm font-semibold tabular-nums',
                  nextVisitState === 'missed' && 'text-danger',
                )}
              >
                <MapPin size={18} className="shrink-0" />
                {formatDateTime(file.nextVisit.at)}
                {nextVisitState === 'missed' && ` · ${t('debts.next.missedShort')}`}
              </p>
              <p className="text-sm text-ink-muted">
                {t(`hard.place.${file.nextVisit.place}`)}
                {file.nextVisit.note && ` · ${file.nextVisit.note}`}
              </p>
            </div>
          ) : (
            <p className="text-sm text-ink-muted">{t('hard.nextVisit.none')}</p>
          )}
        </section>
      )}
    </>
  )
}
