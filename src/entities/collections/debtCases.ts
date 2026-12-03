import { useEffect } from 'react'
import { adminsStore, roleIn } from '../admins/admins'
import { rolesStore } from '../admins/roles'
import { applicationsStore, type Application } from '../applications/applications'
import { clientsStore } from '../clients/clients'
import { hardAfterDays, useHardAfterDays } from './collectionSettings'
import { contactsStore, type CallResult } from './contacts'
import { daysLate, paymentsStore, progressOf, type Payment } from './payments'
import type { Workspace } from '@/shared/config/workspaces'
import { addDays, startOfDay } from '@/shared/lib/dates'
import { createStore } from '@/shared/lib/createStore'

/**
 * Where a late nasiya stands in the collectors' work, as columns on the Qarzdorlar board.
 * `new` and `closed` are set by the system only: a nasiya that goes late opens as `new`,
 * one whose late amount reaches 0 closes, and a closed one that goes late again reopens.
 */
export const DEBT_STATUSES = [
  'new',
  'firstCall',
  'repeatCall',
  'promised',
  'noAnswer',
  'refused',
  'court',
  'phoneOff',
  'closed',
] as const
export type DebtStatus = (typeof DEBT_STATUSES)[number]

/** Statuses only the system sets; an admin cannot pick or drop onto them. */
export const AUTO_STATUSES: readonly DebtStatus[] = ['new', 'closed']
export const MANUAL_STATUSES = DEBT_STATUSES.filter((status) => !AUTO_STATUSES.includes(status))

export const DEBT_TONES: Record<DebtStatus, 'success' | 'warning' | 'danger' | 'info' | 'neutral'> =
  {
    new: 'info',
    firstCall: 'neutral',
    repeatCall: 'neutral',
    promised: 'success',
    noAnswer: 'warning',
    refused: 'danger',
    court: 'danger',
    phoneOff: 'warning',
    closed: 'success',
  }

/** From this many days late a debt is "Kritik". */
export const CRITICAL_DAYS = 8

/** Who the system's own changes are written as. */
export const SYSTEM_ACTOR = 'Tizim'

export type StatusChange = {
  at: Date
  by: string
  from?: DebtStatus
  to: DebtStatus
  comment?: string
}

/**
 * The two stages of collecting (Birzum, Fortuna, Vodiy). Soft: operators call (the nine statuses above). Hard: a field
 * collector visits the client (`HARD_STATUSES`). A file moves to Hard by itself on
 * `hardAfterDays` days late; an admin can also move it either way with a reason.
 */
export const DEBT_STAGES = ['soft', 'hard'] as const
export type DebtStage = (typeof DEBT_STAGES)[number]

/**
 * Where a file in Hard collection stands, as columns on the Hard board. `handed` (just moved to
 * Hard) and `closed` are the system's; the rest come from visits or a move with a reason.
 */
export const HARD_STATUSES = [
  'handed',
  'visitPlanned',
  'promised',
  'notFound',
  'refused',
  'closed',
] as const
export type HardStatus = (typeof HARD_STATUSES)[number]
export const AUTO_HARD_STATUSES: readonly HardStatus[] = ['handed', 'closed']
export const MANUAL_HARD_STATUSES = HARD_STATUSES.filter(
  (status) => !AUTO_HARD_STATUSES.includes(status),
)

export const HARD_TONES: Record<HardStatus, 'success' | 'warning' | 'danger' | 'info' | 'neutral'> =
  {
    handed: 'info',
    visitPlanned: 'neutral',
    promised: 'success',
    notFound: 'warning',
    refused: 'danger',
    closed: 'success',
  }

/** What a field visit ended with. */
export const VISIT_RESULTS = [
  'promised',
  'refused',
  'relative',
  'notHome',
  'moved',
  'paid',
] as const
export type VisitResult = (typeof VISIT_RESULTS)[number]

/** Where the collector went: the address on the passport (propiska), the workplace, or another. */
export const VISIT_PLACES = ['home', 'work', 'other'] as const
export type VisitPlace = (typeof VISIT_PLACES)[number]

/** One field visit, as the collector writes it down. */
export type Visit = {
  id: string
  at: Date
  /** The field collector. */
  by: string
  place: VisitPlace
  address: string
  result: VisitResult
  promiseDate?: Date
  comment?: string
  /** A photo the collector took at the address. */
  photo?: string
  statusAfter: HardStatus
}

export type StageChange = {
  at: Date
  by: string
  to: DebtStage
  reason?: string
  /** Moved by the days-late rule, not by a person. */
  auto?: boolean
  /** Days late at the moment, for the history. */
  days?: number
}

export type HardChange = {
  at: Date
  by: string
  from?: HardStatus
  to: HardStatus
  comment?: string
}

/**
 * The collectors' file on one late nasiya. One per nasiya for its whole life: closing and
 * reopening happen on the same file, so its history stays in one place.
 */
export type DebtCase = {
  /** The nasiya's (ariza's) id. */
  id: string
  clientId: string
  status: DebtStatus
  /** The admin in charge; none until someone assigns it. */
  operatorId?: string
  nextCall?: { at: Date; note?: string }
  /** Every status change, oldest first. */
  history: StatusChange[]
  /** Soft (calls) or Hard (field visits). None means Soft. */
  stage?: DebtStage
  /** Every move between the stages, oldest first. */
  stageChanges?: StageChange[]
  /** An admin brought it back to Soft after the days rule, so the rule leaves it there. */
  keptSoft?: boolean
  hardStatus?: HardStatus
  /** Every Hard status change, oldest first. */
  hardHistory?: HardChange[]
  /** The field collector in charge of the visits. */
  collectorId?: string
  nextVisit?: { at: Date; place: VisitPlace; note?: string }
  /** Every field visit, oldest first. */
  visits?: Visit[]
}

export const stageOf = (file: DebtCase): DebtStage => file.stage ?? 'soft'

/** The Hard status a visit result moves a file to, unless the collector picks another one. */
export const statusAfterVisit = (result: VisitResult, current: HardStatus): HardStatus => {
  const map: Partial<Record<VisitResult, HardStatus>> = {
    promised: 'promised',
    refused: 'refused',
    relative: 'visitPlanned',
    notHome: 'visitPlanned',
    moved: 'notFound',
  }
  return map[result] ?? (current === 'handed' || current === 'closed' ? 'visitPlanned' : current)
}

/** Moves a file to Hard collection. */
export function toHard<T extends DebtCase>(
  file: T,
  at: Date,
  by: string,
  extra: Partial<StageChange>,
): T {
  return {
    ...file,
    stage: 'hard',
    keptSoft: false,
    hardStatus: 'handed',
    nextCall: undefined,
    stageChanges: [...(file.stageChanges ?? []), { at, by, to: 'hard', ...extra }],
    hardHistory: [...(file.hardHistory ?? []), { at, by, from: file.hardStatus, to: 'handed' }],
  }
}

/** Brings a file back to Soft collection. */
export function toSoft<T extends DebtCase>(
  file: T,
  at: Date,
  by: string,
  extra: Partial<StageChange>,
): T {
  return {
    ...file,
    stage: 'soft',
    nextVisit: undefined,
    stageChanges: [...(file.stageChanges ?? []), { at, by, to: 'soft', ...extra }],
  }
}

/** The status a call result moves a debt to, unless the admin picks another one. */
export const statusAfterCall = (result: CallResult, current: DebtStatus): DebtStatus => {
  const map: Partial<Record<CallResult, DebtStatus>> = {
    promised: 'promised',
    askedDelay: 'promised',
    noAnswer: 'noAnswer',
    unavailable: 'phoneOff',
    refused: 'refused',
    answered: 'repeatCall',
  }
  const next = map[result]
  if (next) return next
  // Already paid, other: stays, or leaves "new" for "first call"
  return current === 'new' || current === 'closed' ? 'firstCall' : current
}

/**
 * Active admins who may work on a workspace's debts: Birzum's Qarzdorlar (`debts`), or a brand's
 * (`mlOverdue`, the brands' Qarzdorlar).
 */
export function operatorsOf(workspace: Workspace = 'birzum') {
  const section = workspace === 'birzum' ? 'debts' : 'mlOverdue'
  const roles = rolesStore.getAll()
  return adminsStore
    .getAll()
    .filter((admin) => admin.status === 'active')
    .filter((admin) => {
      const role = roles.find((item) => item.id === roleIn(admin, workspace))
      return !!role?.access[section]?.includes('update')
    })
}

/** A closed file whose debt went late again: it starts over as `new` in Soft. */
export function reopenedFile<T extends DebtCase>(file: T, today: Date): T {
  const reopened: T = {
    ...file,
    status: 'new',
    keptSoft: false,
    hardStatus: undefined,
    history: [...file.history, { at: today, by: SYSTEM_ACTOR, from: 'closed', to: 'new' }],
  }
  return stageOf(file) === 'hard'
    ? (toSoft(reopened, today, SYSTEM_ACTOR, { auto: true }) as T)
    : reopened
}

/** A file whose late amount reached 0: closed, in Hard too when it was there. */
export function closedFile<T extends DebtCase>(file: T, today: Date): T {
  const closed: T = {
    ...file,
    status: 'closed',
    nextCall: undefined,
    nextVisit: undefined,
    history: [...file.history, { at: today, by: SYSTEM_ACTOR, from: file.status, to: 'closed' }],
  }
  if (stageOf(file) === 'hard') {
    closed.hardStatus = 'closed'
    closed.hardHistory = [
      ...(file.hardHistory ?? []),
      { at: today, by: SYSTEM_ACTOR, from: file.hardStatus, to: 'closed' },
    ]
  }
  return closed
}

/**
 * Moves every open Soft file that reached `hardDays` days late to Hard collection, unless an
 * admin brought it back to Soft. `sinceOf` gives the day a file's debt went late. Returns the list
 * unchanged when nothing moved.
 */
export function stagedBy<T extends DebtCase>(
  cases: T[],
  today: Date,
  hardDays: number,
  sinceOf: (file: T) => Date | undefined,
): T[] {
  let changed = false
  const next = cases.map((file) => {
    if (file.status === 'closed' || stageOf(file) === 'hard' || file.keptSoft) return file
    const since = sinceOf(file)
    const days = since ? daysLate(since, today) : 0
    if (days < hardDays) return file
    changed = true
    return toHard(file, since ? addDays(since, hardDays) : today, SYSTEM_ACTOR, {
      auto: true,
      days: hardDays,
    }) as T
  })
  return changed ? next : cases
}

const isRunning = (application: Application) =>
  application.status === 'handed' || application.status === 'closed'

/**
 * Opens a file for every nasiya that went late, closes the ones whose late amount reached 0 and
 * reopens closed ones that went late again. Returns the list unchanged when nothing moved.
 */
function synced(cases: DebtCase[], applications: Application[], payments: Payment[], today: Date) {
  let changed = false
  const byId = new Map(cases.map((item) => [item.id, item]))
  const next = [...cases]
  for (const application of applications) {
    if (!isRunning(application)) continue
    const progress = progressOf(application, payments, today)
    const file = byId.get(application.id)
    if (progress.overdue > 0) {
      if (!file) {
        changed = true
        next.push({
          id: application.id,
          clientId: application.clientId,
          status: 'new',
          history: [{ at: progress.overdueSince ?? today, by: SYSTEM_ACTOR, to: 'new' }],
        })
      } else if (file.status === 'closed') {
        changed = true
        next[next.indexOf(file)] = reopenedFile(file, today)
      }
    } else if (file && file.status !== 'closed') {
      changed = true
      next[next.indexOf(file)] = closedFile(file, today)
    }
  }
  return changed ? next : cases
}

/** Birzum's Soft → Hard moves, by the day each nasiya went late. */
const staged = (
  cases: DebtCase[],
  applications: Application[],
  payments: Payment[],
  today: Date,
  hardDays: number,
) =>
  stagedBy(cases, today, hardDays, (file) => {
    const application = applications.find((item) => item.id === file.id)
    return application && progressOf(application, payments, today).overdueSince
  })

// Sample files: the system opens one for every late nasiya; the late shoppers' calls set where
// theirs stand, a few move on by hand, and a few repaid ones show as closed. Replace with the API.
function seed(): DebtCase[] {
  const today = new Date()
  const applications = applicationsStore.getAll()
  const payments = paymentsStore.getAll()
  const contacts = contactsStore.getAll()
  const operators = operatorsOf()
  const files = synced([], applications, payments, today)

  const extra: DebtStatus[] = ['firstCall', 'repeatCall', 'court', 'phoneOff']
  const out = files.map((file, i) => {
    const call = contacts.find((c) => c.applicationId === file.id && c.channel === 'call')
    const opened = file.history[0].at
    // A third of the files nobody has taken yet; the rest spread over the operators
    const operator =
      i % 3 === 2 ? undefined : operators[(i - Math.floor(i / 3)) % Math.max(1, operators.length)]
    let status: DebtStatus = 'new'
    if (call?.result) status = statusAfterCall(call.result, 'new')
    else if (i % 5 === 1) status = extra[Math.floor(i / 5) % extra.length]
    const history: StatusChange[] = [...file.history]
    if (status !== 'new')
      history.push({
        at: call?.at ?? addDays(opened, 2),
        by: call?.by ?? operator?.name ?? 'Dilshod Karimov',
        from: 'new',
        to: status,
        comment:
          status === 'court' ? 'Uch oy javob bermadi, hujjatlar yuristga berildi.' : undefined,
      })
    const start = startOfDay(today)
    const nextCall =
      status === 'new' || status === 'court'
        ? undefined
        : {
            // Some missed yesterday, some later today, some tomorrow
            at:
              i % 3 === 0
                ? new Date(addDays(start, -1).getTime() + (10 + (i % 8)) * 3_600_000)
                : i % 3 === 1
                  ? new Date(today.getTime() + (1 + (i % 3)) * 3_600_000)
                  : new Date(addDays(start, 1).getTime() + (10 + (i % 8)) * 3_600_000),
            note: i % 2 ? 'Maoshdan keyin qayta qoʻngʻiroq' : undefined,
          }
    return {
      ...file,
      status,
      operatorId: operator?.id,
      nextCall,
      history,
    }
  })

  // A few nasiyas that were late and are repaid now
  applications
    .filter((application) => application.status === 'closed')
    .slice(0, 4)
    .forEach((application, i) => {
      const closedAt = application.history.find((entry) => entry.status === 'closed')?.at ?? today
      const opened = addDays(closedAt, -12 - i * 3)
      out.push({
        id: application.id,
        clientId: application.clientId,
        status: 'closed',
        operatorId: operators[i % Math.max(1, operators.length)]?.id,
        nextCall: undefined,
        history: [
          { at: opened, by: SYSTEM_ACTOR, to: 'new' },
          {
            at: addDays(opened, 1),
            by: operators[i % Math.max(1, operators.length)]?.name ?? 'Dilshod Karimov',
            from: 'new',
            to: 'promised',
            comment: 'Hafta oxirigacha toʻlashini aytdi.',
          },
          { at: closedAt, by: SYSTEM_ACTOR, from: 'promised', to: 'closed' },
        ],
      })
    })
  const clients = new Map(clientsStore.getAll().map((client) => [client.id, client]))
  return withHardSamples(
    staged(out, applications, payments, today, hardAfterDays()),
    today,
    operators,
    (file) => clients.get(file.clientId)?.address ?? '—',
  )
}

const VISIT_NOTES: Partial<Record<VisitResult, string>> = {
  promised: 'Uyda oʻzi chiqdi, oy oxirigacha toʻlashini aytdi. Tilxat yozib berdi.',
  refused: 'Toʻlamasligini aytdi, mahsulotdan norozi. Yuristga berish kerak.',
  relative: 'Onasi bilan gaplashildi, oʻgʻli ishda ekan. Kechqurun qayta borish kerak.',
  notHome: 'Eshikni hech kim ochmadi, qoʻshnilar kechqurun kelishini aytdi.',
  moved: 'Bu manzildan koʻchib ketgan, yangi manzili nomaʼlum.',
}

/**
 * Gives the sample files that are in Hard a believable state: a field collector, the visits so
 * far, the status they led to and the next visit. Replace with the API.
 */
export function withHardSamples<T extends DebtCase>(
  cases: T[],
  today: Date,
  collectors: { id: string; name: string }[],
  addressOf: (file: T) => string,
): T[] {
  const plan: (VisitResult | null)[] = [null, 'notHome', 'promised', 'moved', 'refused', 'relative']
  let n = 0
  return cases.map((file): T => {
    if (stageOf(file) !== 'hard' || file.status === 'closed') return file
    const i = n++
    const handedAt = file.stageChanges?.[file.stageChanges.length - 1]?.at ?? today
    const collector = i % 4 === 3 ? undefined : collectors[(i + 1) % Math.max(1, collectors.length)]
    const result = plan[i % plan.length]
    const start = startOfDay(today)
    const address = addressOf(file)
    if (!result || !collector) {
      if (!collector) return file
      // Taken by a collector, first visit booked for tomorrow
      return {
        ...file,
        collectorId: collector.id,
        hardStatus: 'visitPlanned',
        hardHistory: [
          ...(file.hardHistory ?? []),
          { at: addDays(handedAt, 1), by: collector.name, from: 'handed', to: 'visitPlanned' },
        ],
        nextVisit: { at: new Date(addDays(start, 1).getTime() + 11 * 3_600_000), place: 'home' },
      }
    }
    const visitAt = new Date(
      Math.min(addDays(handedAt, 2).getTime(), addDays(start, -1).getTime()) + 15 * 3_600_000,
    )
    const status = statusAfterVisit(result, 'handed')
    const visit: Visit = {
      id: `${file.id}-v1`,
      at: visitAt,
      by: collector.name,
      place: result === 'relative' ? 'work' : 'home',
      address,
      result,
      promiseDate: result === 'promised' ? addDays(start, 5) : undefined,
      comment: VISIT_NOTES[result],
      statusAfter: status,
    }
    const again = status === 'visitPlanned' || status === 'promised'
    return {
      ...file,
      collectorId: collector.id,
      hardStatus: status,
      hardHistory: [
        ...(file.hardHistory ?? []),
        { at: visitAt, by: collector.name, from: 'handed', to: status, comment: visit.comment },
      ],
      visits: [visit],
      nextVisit: again
        ? {
            // Some missed yesterday, some today, some later
            at: new Date(addDays(start, (i % 3) - 1).getTime() + (10 + (i % 6)) * 3_600_000),
            place: visit.place,
            note: status === 'promised' ? 'Vaʼda kuni tekshirish' : undefined,
          }
        : undefined,
    }
  })
}

export const debtCasesStore = createStore<DebtCase>(seed())

/**
 * Runs the system's opening, closing and Soft → Hard moves whenever the nasiyalar, payments or the
 * Hard threshold change.
 */
export function useSyncedDebtCases(today: Date) {
  const applications = applicationsStore.useAll()
  const payments = paymentsStore.useAll()
  const cases = debtCasesStore.useAll()
  const hardDays = useHardAfterDays()
  useEffect(() => {
    const current = debtCasesStore.getAll()
    const next = staged(
      synced(current, applications, payments, today),
      applications,
      payments,
      today,
      hardDays,
    )
    if (next !== current) debtCasesStore.replaceAll(next)
  }, [applications, payments, today, hardDays])
  return cases
}

/** A nasiya's late figures for the board and the file. */
export function lateOf(application: Application, payments: Payment[], today: Date) {
  const progress = progressOf(application, payments, today)
  return {
    progress,
    overdue: progress.overdue,
    overdueCount: progress.overdueCount,
    since: progress.overdueSince,
    days: progress.overdueSince ? daysLate(progress.overdueSince, today) : 0,
    remaining: progress.remaining,
  }
}
