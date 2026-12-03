import { ImageOff } from 'lucide-react'
import { useState } from 'react'
import { logAction } from '@/entities/audit/audit'
import {
  collectionSettingsStore,
  HARD_DAYS_MAX,
  HARD_DAYS_MIN,
  useCollectionSettings,
  useHardAfterDays,
} from '@/entities/collections/collectionSettings'
import {
  MANUAL_HARD_STATUSES,
  statusAfterVisit,
  toHard,
  toSoft,
  VISIT_PLACES,
  VISIT_RESULTS,
  type DebtCase,
  type DebtStage,
  type HardStatus,
  type VisitPlace,
  type VisitResult,
} from '@/entities/collections/debtCases'
import { useAdmin } from '@/entities/session/session'
import type { Workspace } from '@/shared/config/workspaces'
import { useI18n } from '@/shared/i18n/useI18n'
import { newId } from '@/shared/lib/createStore'
import { parseDate, startOfDay } from '@/shared/lib/dates'
import { formatDateTime } from '@/shared/lib/format'
import { toast } from '@/shared/lib/toast'
import { Button } from '@/shared/ui/Button'
import { ChoiceGrid } from '@/shared/ui/ChoiceGrid'
import { DateField } from '@/shared/ui/DateField'
import { ImageField } from '@/shared/ui/ImageField'
import { Modal } from '@/shared/ui/Modal'
import { NumberField } from '@/shared/ui/NumberField'
import { SelectField } from '@/shared/ui/SelectField'
import { TextAreaField } from '@/shared/ui/TextAreaField'
import { TextField } from '@/shared/ui/TextField'
import type { DebtTarget } from '../lib/board'
import { atSlot, dateText, slotOf } from '../lib/rows'
import { footer } from '../lib/dialogFooter'
import { DayAndTime } from './DebtDialogs'

/** The moment a change is saved. */
const stamp = () => new Date()

/** Moves a Hard file to another status and writes it into its Hard history. */
function moveHard(
  target: DebtTarget,
  file: DebtCase,
  to: HardStatus,
  by: string,
  comment?: string,
) {
  const fresh = target.store.getAll().find((item) => item.id === file.id) ?? file
  if ((fresh.hardStatus ?? 'handed') === to) return
  target.store.update(file.id, {
    hardStatus: to,
    hardHistory: [
      ...(fresh.hardHistory ?? []),
      { at: new Date(), by, from: fresh.hardStatus ?? 'handed', to, comment },
    ],
  })
}

/**
 * Writes down a field visit: the result, where and when, what the client promised, the
 * collector's note and a photo, the next visit, and the Hard status it moves the file to.
 */
export function VisitModal({
  file,
  target,
  homeAddress,
  onClose,
}: {
  file: DebtCase
  target: DebtTarget
  /** The client's address on the passport, filled in for «Propiska manzili». */
  homeAddress: string
  onClose: () => void
}) {
  const { t } = useI18n()
  const admin = useAdmin()
  const [now] = useState(() => new Date())
  const current = file.hardStatus ?? 'handed'
  const [result, setResult] = useState<VisitResult>('promised')
  const [day, setDay] = useState(dateText(now))
  const [slot, setSlot] = useState(slotOf(now))
  const [place, setPlace] = useState<VisitPlace>(file.nextVisit?.place ?? 'home')
  const [address, setAddress] = useState(place === 'home' ? homeAddress : '')
  const [promise, setPromise] = useState('')
  const [comment, setComment] = useState('')
  const [photo, setPhoto] = useState<string | undefined>()
  const [nextDay, setNextDay] = useState('')
  const [nextSlot, setNextSlot] = useState('11:00')
  const [status, setStatus] = useState<HardStatus>(statusAfterVisit('promised', current))
  const [statusTouched, setStatusTouched] = useState(false)
  const [submitted, setSubmitted] = useState(false)

  const today = startOfDay(now)
  const visitDate = parseDate(day)
  const promiseDate = parseDate(promise)
  const nextDate = parseDate(nextDay)
  const errors = {
    at: !visitDate ? t('error.required') : visitDate > today ? t('debts.error.future') : undefined,
    address: address.trim() ? undefined : t('error.required'),
    promise:
      result !== 'promised'
        ? undefined
        : !promiseDate
          ? t('error.required')
          : promiseDate < today
            ? t('contact.error.pastDate')
            : undefined,
    next: nextDay && (!nextDate || nextDate < today) ? t('contact.error.pastDate') : undefined,
  }

  const pickResult = (value: VisitResult) => {
    setResult(value)
    if (!statusTouched) setStatus(statusAfterVisit(value, current))
  }
  const pickPlace = (value: VisitPlace) => {
    setPlace(value)
    if (value === 'home') setAddress(homeAddress)
    else if (address === homeAddress) setAddress('')
  }

  const save = () => {
    setSubmitted(true)
    if (errors.at || errors.address || errors.promise || errors.next) return
    const by = admin?.name ?? '—'
    const fresh = target.store.getAll().find((item) => item.id === file.id) ?? file
    const label = t(`hard.visit.result.${result}`)
    target.store.update(file.id, {
      visits: [
        ...(fresh.visits ?? []),
        {
          id: newId(),
          at: atSlot(visitDate!, slot),
          by,
          place,
          address: address.trim(),
          result,
          promiseDate: result === 'promised' ? (promiseDate ?? undefined) : undefined,
          comment: comment.trim() || undefined,
          photo,
          statusAfter: status,
        },
      ],
      nextVisit: nextDate ? { at: atSlot(nextDate, nextSlot), place } : undefined,
    })
    moveHard(target, file, status, by, label)
    logAction({
      section: target.section,
      kind: 'update',
      action: 'audit.a.debtVisit',
      params: { result: label },
      target: target.name,
      href: target.href,
      changes:
        current !== status
          ? [
              {
                field: 'hard.status',
                from: t(`hard.status.${current}`),
                to: t(`hard.status.${status}`),
              },
            ]
          : undefined,
    })
    toast(t('hard.visit.saved'))
    onClose()
  }

  return (
    <Modal
      open
      onClose={onClose}
      eyebrow={target.name}
      title={t('hard.visit.title')}
      size="wide"
      footer={footer(onClose, save, t('common.cancel'), t('common.save'))}
    >
      <ChoiceGrid
        label={t('hard.visit.result')}
        columns={3}
        options={VISIT_RESULTS.map((value) => ({
          value,
          label: t(`hard.visit.result.${value}`),
        }))}
        value={result}
        onChange={pickResult}
      />
      <div className="grid gap-4 md:grid-cols-2">
        <DayAndTime
          label={t('hard.visit.at')}
          day={day}
          onDay={setDay}
          slot={slot}
          onSlot={setSlot}
          error={submitted ? errors.at : undefined}
        />
        {result === 'promised' && (
          <DateField
            label={t('contact.promiseDate')}
            placeholder="dd.mm.yyyy"
            value={promise}
            onChange={setPromise}
            error={submitted ? errors.promise : undefined}
          />
        )}
      </div>
      <ChoiceGrid
        label={t('hard.place')}
        columns={3}
        options={VISIT_PLACES.map((value) => ({ value, label: t(`hard.place.${value}`) }))}
        value={place}
        onChange={pickPlace}
      />
      <TextField
        label={t('hard.visit.address')}
        placeholder={t('hard.visit.address.placeholder')}
        value={address}
        onChange={(e) => setAddress(e.target.value)}
        error={submitted ? errors.address : undefined}
      />
      <TextAreaField
        label={t('hard.visit.comment')}
        placeholder={t('hard.visit.comment.placeholder')}
        value={comment}
        onChange={(e) => setComment(e.target.value)}
        rows={3}
      />
      <ImageField
        label={t('hard.visit.photo')}
        hint={t('hard.visit.photo.hint')}
        preview={
          photo ? (
            <img src={photo} alt="" className="size-20 shrink-0 rounded-control object-cover" />
          ) : (
            <span className="grid size-20 shrink-0 place-items-center rounded-control bg-surface text-ink-subtle">
              <ImageOff size={24} />
            </span>
          )
        }
        value={photo}
        onChange={setPhoto}
      />
      <div className="grid gap-4 md:grid-cols-2">
        <DayAndTime
          label={t('hard.nextVisit')}
          day={nextDay}
          onDay={setNextDay}
          slot={nextSlot}
          onSlot={setNextSlot}
          error={submitted ? errors.next : undefined}
          allowEmpty
        />
        <SelectField
          label={t('hard.statusAfter')}
          options={MANUAL_HARD_STATUSES.map((value) => ({
            value,
            label: t(`hard.status.${value}`),
          }))}
          value={status === 'handed' || status === 'closed' ? 'visitPlanned' : status}
          onChange={(value) => {
            setStatusTouched(true)
            setStatus(value)
          }}
          hint={t('debts.statusAfter.hint')}
        />
      </div>
    </Modal>
  )
}

/** Sets, moves or removes the next field visit. */
export function NextVisitModal({
  file,
  target,
  onClose,
}: {
  file: DebtCase
  target: DebtTarget
  onClose: () => void
}) {
  const { t } = useI18n()
  const admin = useAdmin()
  const [now] = useState(() => new Date())
  const [day, setDay] = useState(file.nextVisit ? dateText(file.nextVisit.at) : '')
  const [slot, setSlot] = useState(file.nextVisit ? slotOf(file.nextVisit.at) : '11:00')
  const [place, setPlace] = useState<VisitPlace>(file.nextVisit?.place ?? 'home')
  const [note, setNote] = useState(file.nextVisit?.note ?? '')
  const [submitted, setSubmitted] = useState(false)
  const date = parseDate(day)
  const error = !date
    ? t('error.required')
    : date < startOfDay(now)
      ? t('contact.error.pastDate')
      : undefined

  const log = (to: string) =>
    logAction({
      section: target.section,
      kind: 'update',
      action: 'audit.a.debtNextVisit',
      target: target.name,
      href: target.href,
      changes: [
        {
          field: 'hard.nextVisit',
          from: file.nextVisit ? formatDateTime(file.nextVisit.at) : '—',
          to,
        },
      ],
    })

  const save = () => {
    setSubmitted(true)
    if (error) return
    const at = atSlot(date!, slot)
    target.store.update(file.id, { nextVisit: { at, place, note: note.trim() || undefined } })
    if ((file.hardStatus ?? 'handed') === 'handed')
      moveHard(target, file, 'visitPlanned', admin?.name ?? '—', t('hard.nextVisit.planned'))
    log(formatDateTime(at))
    toast(t('hard.nextVisit.saved'))
    onClose()
  }

  return (
    <Modal
      open
      onClose={onClose}
      eyebrow={target.name}
      title={t('hard.nextVisit.title')}
      footer={
        <>
          {file.nextVisit && (
            <Button
              size="sm"
              variant="ghost"
              className="px-4! text-danger!"
              onClick={() => {
                target.store.update(file.id, { nextVisit: undefined })
                log('—')
                toast(t('hard.nextVisit.removed'))
                onClose()
              }}
            >
              {t('debts.next.remove')}
            </Button>
          )}
          {footer(onClose, save, t('common.cancel'), t('common.save'))}
        </>
      }
    >
      <DayAndTime
        label={t('debts.next.day')}
        day={day}
        onDay={setDay}
        slot={slot}
        onSlot={setSlot}
        error={submitted ? error : undefined}
      />
      <ChoiceGrid
        label={t('hard.place')}
        columns={3}
        options={VISIT_PLACES.map((value) => ({ value, label: t(`hard.place.${value}`) }))}
        value={place}
        onChange={setPlace}
      />
      <TextAreaField
        label={t('debts.next.note')}
        placeholder={t('hard.nextVisit.note.placeholder')}
        value={note}
        onChange={(e) => setNote(e.target.value)}
        rows={2}
      />
    </Modal>
  )
}

/**
 * Moves a Hard file to another status with a reason. Opened from the file, or when a card is
 * dropped on another column of the Hard board (then the new status is already picked).
 */
export function HardStatusModal({
  file,
  target,
  to,
  onClose,
}: {
  file: DebtCase
  target: DebtTarget
  to?: HardStatus
  onClose: () => void
}) {
  const { t } = useI18n()
  const admin = useAdmin()
  const current = file.hardStatus ?? 'handed'
  const first = MANUAL_HARD_STATUSES.find((value) => value !== current) ?? 'visitPlanned'
  const [status, setStatus] = useState<HardStatus>(to ?? first)
  const [comment, setComment] = useState('')
  const [submitted, setSubmitted] = useState(false)
  const errors = {
    status: status === current ? t('debts.error.sameStatus') : undefined,
    comment: comment.trim() ? undefined : t('error.required'),
  }

  const save = () => {
    setSubmitted(true)
    if (errors.status || errors.comment) return
    moveHard(target, file, status, admin?.name ?? '—', comment.trim())
    logAction({
      section: target.section,
      kind: 'update',
      action: 'audit.a.debtStatus',
      target: target.name,
      href: target.href,
      changes: [
        { field: 'hard.status', from: t(`hard.status.${current}`), to: t(`hard.status.${status}`) },
      ],
    })
    toast(t('debts.status.saved'))
    onClose()
  }

  return (
    <Modal
      open
      onClose={onClose}
      eyebrow={target.name}
      title={t('debts.status.change')}
      footer={footer(onClose, save, t('common.cancel'), t('common.save'))}
    >
      <p className="text-sm text-ink-muted">
        {t('debts.status.now', { status: t(`hard.status.${current}`) })}
      </p>
      <SelectField
        label={t('debts.status.target')}
        options={MANUAL_HARD_STATUSES.map((value) => ({
          value,
          label: t(`hard.status.${value}`),
        }))}
        value={status}
        onChange={setStatus}
        error={submitted ? errors.status : undefined}
      />
      <TextAreaField
        label={t('debts.status.reason')}
        placeholder={t('debts.status.reason.placeholder')}
        value={comment}
        onChange={(e) => setComment(e.target.value)}
        rows={3}
        error={submitted ? errors.comment : undefined}
      />
    </Modal>
  )
}

/** Gives a Hard file to a field collector, or takes it back to «Biriktirilmagan». */
export function CollectorModal({
  file,
  target,
  onClose,
}: {
  file: DebtCase
  target: DebtTarget
  onClose: () => void
}) {
  const { t } = useI18n()
  const [collector, setCollector] = useState(file.collectorId ?? '')
  const nameOf = (id?: string) =>
    target.operators.find((item) => item.id === id)?.name ?? t('hard.collector.none')

  const save = () => {
    if (collector !== (file.collectorId ?? '')) {
      target.store.update(file.id, { collectorId: collector || undefined })
      logAction({
        section: target.section,
        kind: 'update',
        action: 'audit.a.debtCollector',
        target: target.name,
        href: target.href,
        changes: [
          {
            field: 'hard.collector',
            from: nameOf(file.collectorId),
            to: nameOf(collector || undefined),
          },
        ],
      })
      toast(t('hard.collector.saved'))
    }
    onClose()
  }

  return (
    <Modal
      open
      onClose={onClose}
      eyebrow={target.name}
      title={t('hard.collector.title')}
      footer={footer(onClose, save, t('common.cancel'), t('common.save'))}
    >
      <SelectField
        label={t('hard.collector')}
        options={[
          { value: '', label: t('hard.collector.none') },
          ...target.operators.map((admin) => ({ value: admin.id, label: admin.name })),
        ]}
        value={collector}
        onChange={setCollector}
        hint={t('hard.collector.hint')}
      />
    </Modal>
  )
}

/**
 * Moves a file between Soft and Hard collection by hand, with a reason. Bringing one back to Soft
 * after the days rule keeps it there until it is closed.
 */
export function StageModal({
  file,
  target,
  to,
  days,
  onClose,
}: {
  file: DebtCase
  target: DebtTarget
  to: DebtStage
  /** Days late now. */
  days: number
  onClose: () => void
}) {
  const { t } = useI18n()
  const admin = useAdmin()
  const hardDays = useHardAfterDays(target.workspace)
  const [reason, setReason] = useState('')
  const [submitted, setSubmitted] = useState(false)
  const error = reason.trim() ? undefined : t('error.required')
  const from = to === 'hard' ? 'soft' : 'hard'

  const save = () => {
    setSubmitted(true)
    if (error) return
    const fresh = target.store.getAll().find((item) => item.id === file.id) ?? file
    const by = admin?.name ?? '—'
    const extra = { reason: reason.trim(), days }
    const next =
      to === 'hard'
        ? toHard(fresh, stamp(), by, extra)
        : { ...toSoft(fresh, stamp(), by, extra), keptSoft: days >= hardDays }
    target.store.update(file.id, next)
    logAction({
      section: target.section,
      kind: 'update',
      action: 'audit.a.debtStage',
      target: target.name,
      href: target.href,
      changes: [{ field: 'hard.stage', from: t(`hard.stage.${from}`), to: t(`hard.stage.${to}`) }],
    })
    toast(t('hard.stage.saved'))
    onClose()
  }

  return (
    <Modal
      open
      onClose={onClose}
      eyebrow={target.name}
      title={t(to === 'hard' ? 'hard.stage.toHard' : 'hard.stage.toSoft')}
      footer={footer(onClose, save, t('common.cancel'), t('hard.stage.move'))}
    >
      <p className="text-sm text-ink-muted">
        {t(to === 'hard' ? 'hard.stage.toHard.hint' : 'hard.stage.toSoft.hint', {
          days: String(hardDays),
        })}
      </p>
      <TextAreaField
        label={t('debts.status.reason')}
        placeholder={t('hard.stage.reason.placeholder')}
        value={reason}
        onChange={(e) => setReason(e.target.value)}
        rows={3}
        error={submitted ? error : undefined}
      />
    </Modal>
  )
}

/**
 * Sets after how many days late a workspace's nasiya or loan moves to Hard collection by itself.
 * `section` and `href` are the workspace's Qarzdorlar, for the log.
 */
export function HardSettingsModal({
  workspace = 'birzum',
  section = 'debts',
  href = '/debts?stage=hard',
  onClose,
}: {
  workspace?: Workspace
  section?: string
  href?: string
  onClose: () => void
}) {
  const { t } = useI18n()
  const admin = useAdmin()
  const current = useHardAfterDays(workspace)
  const [days, setDays] = useState<number | null>(current)
  const [submitted, setSubmitted] = useState(false)
  const error =
    days === null
      ? t('error.required')
      : days < HARD_DAYS_MIN || days > HARD_DAYS_MAX
        ? t('hard.settings.range', { min: String(HARD_DAYS_MIN), max: String(HARD_DAYS_MAX) })
        : undefined
  const settings = useCollectionSettings(workspace)

  const save = () => {
    setSubmitted(true)
    if (error || days === null) return
    if (days !== current) {
      collectionSettingsStore.update(workspace, {
        hardAfterDays: days,
        history: [
          ...(settings?.history ?? []),
          { at: stamp(), by: admin?.name ?? '—', from: current, to: days },
        ],
      })
      logAction({
        section,
        kind: 'update',
        action: 'audit.a.hardDays',
        target: t('hard.settings.title'),
        href,
        changes: [
          {
            field: 'hard.settings.days',
            from: t('hard.settings.daysValue', { days: String(current) }),
            to: t('hard.settings.daysValue', { days: String(days) }),
          },
        ],
      })
      toast(t('hard.settings.saved'))
    }
    onClose()
  }

  return (
    <Modal
      open
      onClose={onClose}
      title={t('hard.settings.title')}
      footer={footer(onClose, save, t('common.cancel'), t('common.save'))}
    >
      <NumberField
        label={t('hard.settings.days')}
        value={days}
        onChange={setDays}
        suffix={t('hard.settings.suffix')}
        maxDigits={3}
        hint={t('hard.settings.hint')}
        error={submitted ? error : undefined}
      />
      {settings && settings.history.length > 0 && (
        <div className="flex flex-col gap-2 border-t border-line pt-4">
          <p className="text-sm font-semibold">{t('hard.settings.history')}</p>
          <ul className="flex flex-col gap-1.5 text-sm">
            {[...settings.history].reverse().map((entry, i) => (
              <li key={i} className="flex flex-wrap gap-x-2 text-ink-muted tabular-nums">
                <span className="font-medium text-ink">
                  {entry.from} → {entry.to}
                </span>
                <span>
                  {formatDateTime(entry.at)} · {entry.by}
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </Modal>
  )
}
