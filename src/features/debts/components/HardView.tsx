import { Columns3, MapPin, RotateCcw, Rows3, Search } from 'lucide-react'
import { useState, type ReactNode } from 'react'
import { useNavigate } from 'react-router-dom'
import { HARD_STATUSES, HARD_TONES, type HardStatus } from '@/entities/collections/debtCases'
import { useI18n } from '@/shared/i18n/useI18n'
import { cn } from '@/shared/lib/cn'
import { formatDate, formatDateTime, formatSum, groupDigits } from '@/shared/lib/format'
import { formatPhone } from '@/shared/lib/phone'
import { usePagination } from '@/shared/lib/usePagination'
import { Avatar } from '@/shared/ui/Avatar'
import { EmptyState } from '@/shared/ui/EmptyState'
import { FilterSelect } from '@/shared/ui/FilterSelect'
import { PageHeader } from '@/shared/ui/PageHeader'
import { Pagination } from '@/shared/ui/Pagination'
import { RowActions } from '@/shared/ui/RowActions'
import { StatCard } from '@/shared/ui/StatCard'
import { StatusBadge } from '@/shared/ui/StatusBadge'
import { ViewToggle } from '@/shared/ui/ViewToggle'
import { HARD_BOARD } from '../lib/boardKinds'
import { DebtBoard } from './DebtBoard'
import type { BoardRow } from '../lib/board'

const th = 'px-4 py-3 text-left text-xs font-semibold tracking-wide text-ink-muted uppercase'
const CHIPS = [
  'all',
  'visitsToday',
  'mine',
  'unassigned',
  'promised',
  'notFound',
  'refused',
  'closed',
] as const
type Chip = (typeof CHIPS)[number]
const NEXT_FILTERS = ['', 'missed', 'today', 'later', 'none'] as const
type NextFilter = (typeof NEXT_FILTERS)[number]

const statusOf = (row: BoardRow): HardStatus => row.file.hardStatus ?? 'handed'
const lastVisitOf = (row: BoardRow) => row.file.visits?.[row.file.visits.length - 1]

/**
 * Hard collection (Birzum, Fortuna, Vodiy): the late debts a field collector visits. Figures, quick chips,
 * filters, and the files as a kanban by Hard status (main view) or a table.
 */
export function HardView({
  title,
  rows,
  groups,
  groupLabel,
  groupAll,
  searchPlaceholder,
  collectors,
  meId,
  hardDays,
  onMove,
  onVisit,
  actions,
  tabs,
}: {
  title: string
  rows: BoardRow[]
  groups: { value: string; label: string }[]
  /** The group filter: merchants for Birzum, products for a brand. */
  groupLabel?: string
  groupAll?: string
  searchPlaceholder?: string
  collectors: { id: string; name: string }[]
  meId?: string
  /** The threshold, for the empty state. */
  hardDays: number
  onMove: (row: BoardRow, to: HardStatus) => void
  onVisit: (row: BoardRow) => void
  actions?: ReactNode
  tabs?: ReactNode
}) {
  const { t } = useI18n()
  const navigate = useNavigate()
  const [view, setView] = useState<'board' | 'table'>('board')
  const [chip, setChip] = useState<Chip>('all')
  const [query, setQuery] = useState('')
  const [status, setStatus] = useState<'' | HardStatus>('')
  const [merchant, setMerchant] = useState('')
  const [collector, setCollector] = useState('')
  const [next, setNext] = useState<NextFilter>('')

  const isOpen = (row: BoardRow) => row.file.status !== 'closed'
  const chipOk = (row: BoardRow, value: Chip) => {
    switch (value) {
      case 'all':
        return true
      case 'visitsToday':
        return row.nextVisitState === 'today' || row.nextVisitState === 'missed'
      case 'mine':
        return isOpen(row) && !!meId && row.file.collectorId === meId
      case 'unassigned':
        return isOpen(row) && !row.file.collectorId
      case 'closed':
        return !isOpen(row)
      default:
        return isOpen(row) && statusOf(row) === value
    }
  }

  const needle = query.trim().toLowerCase()
  const digits = needle.replace(/\D/g, '')
  const filtered = rows.filter(
    (row) =>
      chipOk(row, chip) &&
      (needle === '' ||
        row.name.toLowerCase().includes(needle) ||
        (digits.length >= 3 && (row.phone.includes(digits) || row.ref.includes(digits)))) &&
      (!status || statusOf(row) === status) &&
      (!merchant || row.groupId === merchant) &&
      (!collector ||
        (collector === 'none' ? !row.file.collectorId : row.file.collectorId === collector)) &&
      (!next || (row.nextVisitState ?? 'none') === next),
  )

  const open = filtered.filter(isOpen)
  const overdueSum = open.reduce((sum, row) => sum + row.overdue, 0)
  const visitsToday = filtered.filter(
    (row) => row.nextVisitState === 'today' || row.nextVisitState === 'missed',
  )
  const promised = open.filter((row) => statusOf(row) === 'promised')
  const notFound = open.filter((row) => statusOf(row) === 'notFound')

  const filtersSet = !!query || !!status || !!merchant || !!collector || !!next
  const reset = () => {
    setQuery('')
    setStatus('')
    setMerchant('')
    setCollector('')
    setNext('')
  }
  const pager = usePagination(
    filtered,
    JSON.stringify([chip, query, status, merchant, collector, next]),
  )

  return (
    <div className="mx-auto flex w-full max-w-page flex-col gap-6 px-4 py-8 lg:px-8">
      <PageHeader title={title} actions={actions} />
      {tabs}

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard
          label={t('hard.stat.open')}
          value={groupDigits(open.length)}
          hint={t('debts.stat.openHint', { sum: formatSum(overdueSum) })}
        />
        <StatCard
          label={t('hard.stat.visitsToday')}
          value={groupDigits(visitsToday.length)}
          hint={t('debts.stat.missed', {
            count: String(visitsToday.filter((row) => row.nextVisitState === 'missed').length),
          })}
        />
        <StatCard
          label={t('debts.stat.promised')}
          value={groupDigits(promised.length)}
          hint={formatSum(promised.reduce((sum, row) => sum + row.overdue, 0))}
        />
        <StatCard
          label={t('hard.status.notFound')}
          value={groupDigits(notFound.length)}
          hint={formatSum(notFound.reduce((sum, row) => sum + row.overdue, 0))}
        />
      </div>

      <div className="flex flex-col rounded-card border border-line bg-canvas">
        <div
          className="flex flex-wrap items-center gap-2 px-4 pt-4"
          role="group"
          aria-label={t('debts.chips')}
        >
          {CHIPS.map((value) => (
            <button
              key={value}
              type="button"
              aria-pressed={chip === value}
              onClick={() => setChip(value)}
              className={cn(
                'flex h-9 items-center gap-1.5 rounded-full border px-3.5 text-sm font-semibold transition-colors',
                chip === value
                  ? 'border-primary bg-primary text-on-primary'
                  : 'border-line text-ink hover:bg-surface',
              )}
            >
              {t(`hard.chip.${value}`)}
              <span
                className={cn('tabular-nums', chip === value ? 'opacity-80' : 'text-ink-muted')}
              >
                {rows.filter((row) => chipOk(row, value)).length}
              </span>
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-2 p-4">
          <label className="flex h-10 min-w-56 flex-1 items-center gap-2 rounded-control bg-surface px-3 text-ink-subtle">
            <Search size={18} className="shrink-0" />
            <span className="sr-only">{searchPlaceholder ?? t('debts.search')}</span>
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={searchPlaceholder ?? t('debts.search')}
              className="min-w-0 flex-1 bg-transparent text-sm text-ink outline-none placeholder:text-ink-subtle"
            />
          </label>
          {view === 'table' && (
            <FilterSelect
              label={t('debts.status')}
              options={[
                { value: '' as const, label: t('debts.status.all') },
                ...HARD_STATUSES.map((value) => ({ value, label: t(`hard.status.${value}`) })),
              ]}
              value={status}
              onChange={setStatus}
            />
          )}
          <FilterSelect
            label={t('hard.nextVisit')}
            options={NEXT_FILTERS.map((value) => ({
              value,
              label: t(value ? `hard.next.f.${value}` : 'debts.next.f.all'),
            }))}
            value={next}
            onChange={setNext}
          />
          <FilterSelect
            label={groupLabel ?? t('products.col.merchant')}
            options={[{ value: '', label: groupAll ?? t('products.allMerchants') }, ...groups]}
            value={merchant}
            onChange={setMerchant}
          />
          <FilterSelect
            label={t('hard.collector')}
            options={[
              { value: '', label: t('hard.collector.all') },
              { value: 'none', label: t('hard.collector.none') },
              ...collectors.map((item) => ({ value: item.id, label: item.name })),
            ]}
            value={collector}
            onChange={setCollector}
          />
          {filtersSet && (
            <button
              type="button"
              onClick={reset}
              className="flex h-10 items-center gap-1.5 rounded-full px-3 text-sm font-semibold text-brand hover:bg-surface"
            >
              <RotateCcw size={16} />
              {t('debts.reset')}
            </button>
          )}
          <div className="ml-auto">
            <ViewToggle
              label={t('debts.view')}
              options={[
                { value: 'board', label: t('debts.view.board'), icon: Columns3 },
                { value: 'table', label: t('debts.view.table'), icon: Rows3 },
              ]}
              value={view}
              onChange={setView}
            />
          </div>
        </div>

        {rows.length === 0 ? (
          <EmptyState
            title={t('hard.empty')}
            hint={t('hard.empty.hint', { days: String(hardDays) })}
          />
        ) : filtered.length === 0 && view === 'table' ? (
          <EmptyState title={t('debts.empty')} />
        ) : view === 'board' ? (
          <DebtBoard rows={filtered} onMove={onMove} kind={HARD_BOARD} />
        ) : (
          <>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[1100px] border-t border-line">
                <thead>
                  <tr className="border-b border-line">
                    <th className={th}>{t('applications.col.client')}</th>
                    <th className={th}>{t('debts.col.nasiya')}</th>
                    <th className={`${th} text-right`}>{t('client.overdue')}</th>
                    <th className={th}>{t('collections.col.late')}</th>
                    <th className={th}>{t('debts.status')}</th>
                    <th className={th}>{t('hard.nextVisit')}</th>
                    <th className={th}>{t('hard.lastVisit')}</th>
                    <th className={th}>{t('hard.collector')}</th>
                    <th className="w-20" />
                  </tr>
                </thead>
                <tbody>
                  {pager.rows.map((row) => {
                    const closed = !isOpen(row)
                    const last = lastVisitOf(row)
                    return (
                      <tr
                        key={row.file.id}
                        onClick={() => navigate(row.href)}
                        className="cursor-pointer border-b border-line last:border-b-0 hover:bg-surface/60"
                      >
                        <td className="px-4 py-3">
                          <div className="flex items-center gap-3">
                            <Avatar initials={row.initials} photoUrl={row.photoUrl} />
                            <div className="flex min-w-0 flex-col">
                              <span className="truncate font-semibold">{row.name}</span>
                              <span className="text-sm whitespace-nowrap text-ink-muted tabular-nums">
                                {formatPhone(row.phone)}
                              </span>
                            </div>
                          </div>
                        </td>
                        <td className="max-w-56 px-4 py-3">
                          <div className="flex flex-col">
                            <span className="text-sm font-medium tabular-nums">{row.ref}</span>
                            <span className="truncate text-xs text-ink-muted">{row.sub}</span>
                          </div>
                        </td>
                        <td className="px-4 py-3 text-right">
                          {closed ? (
                            <span className="text-sm text-ink-subtle">—</span>
                          ) : (
                            <span className="font-semibold whitespace-nowrap text-danger tabular-nums">
                              {formatSum(row.overdue)}
                            </span>
                          )}
                        </td>
                        <td className="px-4 py-3">
                          {!closed && row.days > 0 ? (
                            <StatusBadge tone="danger">
                              {t('collections.days', { days: String(row.days) })}
                            </StatusBadge>
                          ) : (
                            <span className="text-sm text-ink-subtle">—</span>
                          )}
                        </td>
                        <td className="px-4 py-3">
                          <StatusBadge tone={HARD_TONES[statusOf(row)]}>
                            {t(`hard.status.${statusOf(row)}`)}
                          </StatusBadge>
                        </td>
                        <td className="px-4 py-3 text-sm whitespace-nowrap tabular-nums">
                          {row.file.nextVisit && row.nextVisitState !== 'none' ? (
                            <span
                              className={cn(
                                row.nextVisitState === 'missed' && 'font-medium text-danger',
                                row.nextVisitState === 'today' && 'font-medium text-brand',
                              )}
                            >
                              {formatDateTime(row.file.nextVisit.at)}
                            </span>
                          ) : (
                            <span className="text-ink-subtle">—</span>
                          )}
                        </td>
                        <td className="max-w-64 px-4 py-3">
                          {last ? (
                            <div className="flex flex-col">
                              <span className="text-sm font-medium">
                                {t(`hard.visit.result.${last.result}`)}
                              </span>
                              <span className="text-xs text-ink-muted tabular-nums">
                                {formatDate(last.at)} · {t(`hard.place.${last.place}`)}
                              </span>
                            </div>
                          ) : (
                            <span className="text-sm text-ink-subtle">—</span>
                          )}
                        </td>
                        <td className="px-4 py-3 text-sm whitespace-nowrap">
                          {row.collectorName ?? (
                            <span className="text-warning">{t('hard.collector.none')}</span>
                          )}
                        </td>
                        <td className="pr-3">
                          {!closed && (
                            <RowActions
                              actions={[
                                {
                                  icon: MapPin,
                                  label: t('hard.visit.add'),
                                  onClick: () => onVisit(row),
                                },
                              ]}
                            />
                          )}
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
            <Pagination pager={pager} />
          </>
        )}
      </div>
    </div>
  )
}
