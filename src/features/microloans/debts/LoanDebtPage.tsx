import {
  ArrowLeft,
  ArrowLeftRight,
  CalendarClock,
  MapPin,
  PhoneCall,
  Shuffle,
  UserRound,
} from 'lucide-react'
import { useState, type ReactNode } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { CRITICAL_DAYS, stageOf } from '@/entities/collections/debtCases'
import { cardText } from '@/entities/microloans/loans'
import { brandClientPath, brandLoanPath, brandPath, type Brand } from '@/shared/config/workspaces'
import { useI18n } from '@/shared/i18n/useI18n'
import { cn } from '@/shared/lib/cn'
import { formatDate, formatDateTime, formatSum } from '@/shared/lib/format'
import { formatPhone } from '@/shared/lib/phone'
import { Avatar } from '@/shared/ui/Avatar'
import { Button } from '@/shared/ui/Button'
import { EmptyState } from '@/shared/ui/EmptyState'
import { StatCard } from '@/shared/ui/StatCard'
import { StatusBadge } from '@/shared/ui/StatusBadge'
import { PersonContacts } from '@/features/clients/components/PersonContacts'
import { ContactLog } from '@/features/collections/components/ContactLog'
import {
  DebtCallModal,
  DebtStatusModal,
  NextCallModal,
  OperatorModal,
} from '@/features/debts/components/DebtDialogs'
import {
  HardSideCards,
  HistoryCard,
  StageBadges,
  VisitsCard,
} from '@/features/debts/components/DebtFileParts'
import {
  CollectorModal,
  HardStatusModal,
  NextVisitModal,
  StageModal,
  VisitModal,
} from '@/features/debts/components/HardDialogs'
import { loanDebtPath, loanTarget, peopleOf, saveLoanCall, useLoanDebtRows } from './rows'

const card = 'flex flex-col gap-4 rounded-card border border-line bg-canvas p-5'

function Rows({ rows }: { rows: [string, ReactNode][] }) {
  return (
    <dl className="flex flex-col gap-2.5 text-sm">
      {rows.map(([label, value]) => (
        <div key={label} className="grid grid-cols-[112px_minmax(0,1fr)] gap-3">
          <dt className="text-ink-muted">{label}</dt>
          <dd className="font-medium break-words tabular-nums">{value}</dd>
        </div>
      ))}
    </dl>
  )
}

function CardHead({ title, action }: { title: string; action?: ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-3">
      <h2 className="text-lg font-bold">{title}</h2>
      {action}
    </div>
  )
}

const link = 'text-brand underline-offset-2 hover:underline'

/**
 * One late loan's file in Fortuna or Vodiy: what is late and since when, calls (with who picked
 * up), field visits once it is in Hard collection, the whole history, the schedule, the next call
 * or visit and who is in charge.
 */
export function LoanDebtPage({ brand }: { brand: Brand }) {
  const { t } = useI18n()
  const navigate = useNavigate()
  const { id } = useParams()
  const [today] = useState(() => new Date())
  const rows = useLoanDebtRows(brand, today)
  const row = rows.find((item) => item.file.id === id)
  const [modal, setModal] = useState<
    | null
    | 'call'
    | 'status'
    | 'next'
    | 'operator'
    | 'visit'
    | 'hardStatus'
    | 'nextVisit'
    | 'collector'
    | 'stage'
  >(null)

  const back = (
    <button
      type="button"
      onClick={() =>
        navigate(
          row && stageOf(row.file) === 'hard'
            ? `${brandPath(brand, 'debts')}?stage=hard`
            : brandPath(brand, 'debts'),
        )
      }
      className="flex items-center gap-1.5 self-start text-sm font-semibold text-ink-muted hover:text-ink"
    >
      <ArrowLeft size={18} />
      {t('nav.debts')}
    </button>
  )
  if (!row) {
    return (
      <div className="mx-auto flex w-full max-w-page flex-col gap-6 px-4 py-8 lg:px-8">
        {back}
        <EmptyState title={t('debts.notFound')} />
      </div>
    )
  }

  const { file, loan, late, progress } = row
  const closed = file.status === 'closed'
  const name = loan.borrower.name
  const target = loanTarget(brand, name, file.id)
  const others = rows.filter(
    (item) =>
      item.loan.borrower.passport === loan.borrower.passport &&
      item.file.id !== file.id &&
      item.file.status !== 'closed',
  )
  const hard = stageOf(file) === 'hard'
  const paidUpTo = loan.paidCount

  return (
    <div className="mx-auto flex w-full max-w-page flex-col gap-6 px-4 py-8 lg:px-8">
      {back}

      <div className="flex flex-wrap items-center gap-5">
        <Avatar
          initials={name
            .split(' ')
            .slice(0, 2)
            .map((p) => p[0])
            .join('')}
          size="lg"
        />
        <div className="flex min-w-0 flex-1 flex-col gap-1">
          <div className="flex flex-wrap items-center gap-3">
            <h1 className="text-2xl font-bold">{name}</h1>
            <StageBadges file={file} />
            {!closed && row.days >= CRITICAL_DAYS && (
              <StatusBadge tone="danger">{t('debts.critical')}</StatusBadge>
            )}
          </div>
          <p className="text-ink-muted tabular-nums">
            {loan.number} · {row.productName} · {formatPhone(loan.borrower.phone)}
          </p>
        </div>
        {!closed && (
          <div className="flex flex-wrap gap-2">
            <Button size="sm" variant="ghost" onClick={() => setModal('stage')}>
              <ArrowLeftRight size={18} />
              {t(hard ? 'hard.stage.toSoft' : 'hard.stage.toHard')}
            </Button>
            <Button
              size="sm"
              variant="secondary"
              onClick={() => setModal(hard ? 'hardStatus' : 'status')}
            >
              <Shuffle size={18} />
              {t('debts.status.change')}
            </Button>
            <Button
              size="sm"
              variant={hard ? 'secondary' : 'primary'}
              onClick={() => setModal('call')}
            >
              <PhoneCall size={18} />
              {t('contact.call')}
            </Button>
            {hard && (
              <Button size="sm" onClick={() => setModal('visit')}>
                <MapPin size={18} />
                {t('hard.visit.add')}
              </Button>
            )}
          </div>
        )}
      </div>

      {closed && (
        <div className="rounded-card bg-success-soft p-4 text-sm font-medium text-success">
          {t('debts.closedBanner', { date: formatDate(file.history[file.history.length - 1].at) })}
        </div>
      )}

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard
          label={t('client.overdue')}
          value={formatSum(late.amount)}
          hint={t('debts.loanMonths', { count: String(late.months.length) })}
        />
        <StatCard
          label={t('collections.col.late')}
          value={row.days ? t('collections.days', { days: String(row.days) }) : '—'}
          hint={
            loan.overdueSince
              ? t('debts.since', { date: formatDate(loan.overdueSince) })
              : undefined
          }
        />
        <StatCard
          label={t('clients.col.debt')}
          value={formatSum(progress.remaining)}
          hint={t('schedule.progress', {
            paid: String(progress.paid),
            term: String(progress.total),
          })}
        />
        {hard ? (
          <StatCard
            label={t('hard.nextVisit')}
            value={file.nextVisit && !closed ? formatDateTime(file.nextVisit.at) : '—'}
            hint={
              row.nextVisitState === 'missed'
                ? t('debts.next.missedShort')
                : file.nextVisit
                  ? t(`hard.place.${file.nextVisit.place}`)
                  : undefined
            }
          />
        ) : (
          <StatCard
            label={t('debts.nextCall')}
            value={file.nextCall && !closed ? formatDateTime(file.nextCall.at) : '—'}
            hint={
              row.nextCallState === 'missed' ? t('debts.next.missedShort') : file.nextCall?.note
            }
          />
        )}
      </div>

      <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_360px]">
        <div className="flex flex-col gap-6">
          <VisitsCard file={file} />
          <section className="flex flex-col rounded-card border border-line bg-canvas">
            <div className="flex items-center justify-between gap-3 px-5 pt-5">
              <h2 className="text-lg font-bold">{t('debts.calls')}</h2>
              <span className="text-sm text-ink-muted">{row.contacts.length}</span>
            </div>
            <ContactLog contacts={row.contacts} today={today} owing={!closed} />
          </section>

          <HistoryCard file={file} />

          <section className="flex flex-col rounded-card border border-line bg-canvas">
            <div className="flex items-center justify-between gap-3 p-5 pb-3">
              <h2 className="text-lg font-bold">{t('debts.loanSchedule')}</h2>
              <span className="text-sm text-ink-muted">
                {t('schedule.progress', {
                  paid: String(progress.paid),
                  term: String(progress.total),
                })}
              </span>
            </div>
            <table className="w-full border-t border-line text-sm">
              <tbody>
                {progress.schedule.map((item) => {
                  const paid = item.n <= paidUpTo
                  const overdue = !paid && !closed && item.due <= today
                  return (
                    <tr key={item.n} className="border-b border-line last:border-b-0">
                      <td className="w-12 px-5 py-2.5 text-ink-muted">{item.n}</td>
                      <td className="px-3 py-2.5 tabular-nums">{formatDate(item.due)}</td>
                      <td className="px-3 py-2.5 text-right tabular-nums">
                        {formatSum(item.amount)}
                      </td>
                      <td className="px-5 py-2.5 text-right">
                        <StatusBadge tone={paid ? 'success' : overdue ? 'danger' : 'neutral'}>
                          {t(
                            paid
                              ? 'schedule.state.paid'
                              : overdue
                                ? 'schedule.state.overdue'
                                : 'schedule.state.due',
                          )}
                        </StatusBadge>
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </section>
        </div>

        <aside className="flex flex-col gap-6">
          <HardSideCards
            file={file}
            collectorName={row.collectorName}
            nextVisitState={row.nextVisitState}
            onCollector={() => setModal('collector')}
            onNextVisit={() => setModal('nextVisit')}
          />

          <section className={card}>
            <CardHead
              title={t('debts.operator')}
              action={
                !closed && (
                  <Button size="sm" variant="ghost" onClick={() => setModal('operator')}>
                    {t('common.change')}
                  </Button>
                )
              }
            />
            <p className="flex items-center gap-2 text-sm font-medium">
              <UserRound size={18} className="text-ink-subtle" />
              {row.operatorName ?? <span className="text-warning">{t('debts.operator.none')}</span>}
            </p>
          </section>

          {!closed && !hard && (
            <section className={card}>
              <CardHead
                title={t('debts.nextCall')}
                action={
                  <Button size="sm" variant="ghost" onClick={() => setModal('next')}>
                    {file.nextCall ? t('common.change') : t('debts.next.set')}
                  </Button>
                }
              />
              {file.nextCall ? (
                <div className="flex flex-col gap-1">
                  <p
                    className={cn(
                      'flex items-center gap-2 text-sm font-semibold tabular-nums',
                      row.nextCallState === 'missed' && 'text-danger',
                    )}
                  >
                    <CalendarClock size={18} className="shrink-0" />
                    {formatDateTime(file.nextCall.at)}
                    {row.nextCallState === 'missed' && ` · ${t('debts.next.missedShort')}`}
                  </p>
                  {file.nextCall.note && (
                    <p className="text-sm text-ink-muted">{file.nextCall.note}</p>
                  )}
                </div>
              ) : (
                <p className="text-sm text-ink-muted">{t('debts.next.none')}</p>
              )}
            </section>
          )}

          <section className={card}>
            <CardHead title={t('debts.borrower')} />
            <Rows
              rows={[
                [
                  t('debts.client.name'),
                  <Link key="c" to={brandClientPath(brand, file.clientId)} className={link}>
                    {name}
                  </Link>,
                ],
                [t('debts.client.phone'), formatPhone(loan.borrower.phone)],
                ...(row.client
                  ? ([[t('debts.client.address'), row.client.address]] as [string, ReactNode][])
                  : []),
              ]}
            />
            <div className="flex flex-col gap-2 border-t border-line pt-4">
              <p className="text-sm font-semibold">{t('people.title')}</p>
              <PersonContacts contacts={row.client?.contacts ?? []} />
            </div>
          </section>

          <section className={card}>
            <CardHead title={t('debts.loan')} />
            <Rows
              rows={[
                [
                  t('debts.loan.number'),
                  <Link key="l" to={brandLoanPath(brand, loan.id)} className={link}>
                    {loan.number}
                  </Link>,
                ],
                [t('planFact.col.product'), row.productName],
                [t('planFact.col.loanSum'), formatSum(loan.amount)],
                [t('debts.loan.rate'), `${loan.rate}%`],
                [t('debts.nasiya.term'), t('debts.months', { count: String(loan.term) })],
                [t('debts.nasiya.monthly'), progress.next ? formatSum(progress.next.amount) : '—'],
                [t('debts.loan.card'), cardText(loan.card)],
                [t('planFact.col.issued'), formatDate(loan.issuedAt)],
              ]}
            />
          </section>

          {others.length > 0 && (
            <section className={card}>
              <CardHead title={t('debts.others')} />
              <ul className="flex flex-col gap-2">
                {others.map((item) => (
                  <li key={item.file.id}>
                    <Link
                      to={loanDebtPath(brand, item.file.id)}
                      className="flex items-center justify-between gap-3 rounded-control bg-surface px-3 py-2 text-sm hover:bg-navy-100"
                    >
                      <span className="flex min-w-0 flex-col">
                        <span className="font-semibold tabular-nums">{item.loan.number}</span>
                        <span className="truncate text-xs text-ink-muted">
                          {stageOf(item.file) === 'hard'
                            ? `${t('hard.stage.hard')} · ${t(`hard.status.${item.file.hardStatus ?? 'handed'}`)}`
                            : t(`debts.status.${item.file.status}`)}
                        </span>
                      </span>
                      <span className="font-semibold whitespace-nowrap text-danger tabular-nums">
                        {formatSum(item.late.amount)}
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
            </section>
          )}
        </aside>
      </div>

      {modal === 'call' && (
        <DebtCallModal
          file={file}
          target={target}
          others={others.map((item) => ({
            file: item.file,
            href: loanDebtPath(brand, item.file.id),
          }))}
          people={peopleOf(row, t('debts.whom.borrower'), (r) => t(`relation.${r}`))}
          onSave={saveLoanCall}
          onClose={() => setModal(null)}
        />
      )}
      {modal === 'status' && (
        <DebtStatusModal file={file} target={target} onClose={() => setModal(null)} />
      )}
      {modal === 'next' && (
        <NextCallModal file={file} target={target} onClose={() => setModal(null)} />
      )}
      {modal === 'operator' && (
        <OperatorModal file={file} target={target} onClose={() => setModal(null)} />
      )}
      {modal === 'visit' && (
        <VisitModal
          file={file}
          target={target}
          homeAddress={row.client?.address ?? ''}
          onClose={() => setModal(null)}
        />
      )}
      {modal === 'hardStatus' && (
        <HardStatusModal file={file} target={target} onClose={() => setModal(null)} />
      )}
      {modal === 'nextVisit' && (
        <NextVisitModal file={file} target={target} onClose={() => setModal(null)} />
      )}
      {modal === 'collector' && (
        <CollectorModal file={file} target={target} onClose={() => setModal(null)} />
      )}
      {modal === 'stage' && (
        <StageModal
          file={file}
          target={target}
          to={hard ? 'soft' : 'hard'}
          days={row.days}
          onClose={() => setModal(null)}
        />
      )}
    </div>
  )
}
