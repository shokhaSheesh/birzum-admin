import {
  financedOf,
  REJECT_REASONS,
  type Application,
  type RejectReason,
} from '../applications/applications'
import { daysLate, progressOf, type Payment } from '../collections/payments'

/** Where one ariza ended up, from the shop's answer to how the nasiya is being paid. */
export type ArizaOutcome =
  'waiting' | 'rejected' | 'cancelled' | 'returned' | 'onTime' | 'late' | 'hard' | 'closed'

/**
 * A merchant's arizalar as a funnel: how many came in, how many the shop accepted, how many
 * reached the client as a nasiya, and how those nasiyalar are being paid now. «Hard» is late by
 * the Hard collection threshold or more, so it matches Qarzdorlar.
 */
export type Funnel = {
  applications: number
  /** The shop accepted it (the contract started), whatever happened after. */
  accepted: number
  rejected: number
  cancelled: number
  /** Still waiting for the shop, the contract or the hand-over. */
  waiting: number
  /** Goods handed over: the nasiya started (running or paid off). */
  handed: number
  /** Brought back to the shop after hand-over. */
  returned: number
  onTime: number
  late: number
  hard: number
  closed: number
  /** What Birzum financed on the nasiyalar that started. */
  financed: number
  /** Money the shoppers have paid on them. */
  collected: number
  /** What is late on them today. */
  overdue: number
  reasons: Record<RejectReason, number>
}

const empty = (): Funnel => ({
  applications: 0,
  accepted: 0,
  rejected: 0,
  cancelled: 0,
  waiting: 0,
  handed: 0,
  returned: 0,
  onTime: 0,
  late: 0,
  hard: 0,
  closed: 0,
  financed: 0,
  collected: 0,
  overdue: 0,
  reasons: { ...Object.fromEntries(REJECT_REASONS.map((r) => [r, 0])), timeout: 0 } as Record<
    RejectReason,
    number
  >,
})

/** Where one ariza stands today. */
export function outcomeOf(
  application: Application,
  payments: Payment[],
  today: Date,
  hardDays: number,
): ArizaOutcome {
  switch (application.status) {
    case 'rejected':
      return 'rejected'
    case 'cancelled':
      return application.returnReason ? 'returned' : 'cancelled'
    case 'closed':
      return 'closed'
    case 'handed': {
      const since = progressOf(application, payments, today).overdueSince
      if (!since) return 'onTime'
      return daysLate(since, today) >= hardDays ? 'hard' : 'late'
    }
    default:
      return 'waiting'
  }
}

/** The funnel of a set of arizalar (one merchant, filial or seller, for a period). */
export function funnelOf(
  applications: Application[],
  payments: Payment[],
  today: Date,
  hardDays: number,
): Funnel {
  const out = empty()
  const paidBy = new Map<string, number>()
  for (const payment of payments) {
    if (payment.failed) continue
    paidBy.set(payment.applicationId, (paidBy.get(payment.applicationId) ?? 0) + payment.amount)
  }
  for (const application of applications) {
    out.applications++
    if (application.history.some((entry) => entry.status === 'creating')) out.accepted++
    const outcome = outcomeOf(application, payments, today, hardDays)
    out[outcome]++
    if (outcome === 'rejected' && application.rejection) out.reasons[application.rejection.reason]++
    if (outcome === 'onTime' || outcome === 'late' || outcome === 'hard' || outcome === 'closed') {
      out.handed++
      out.financed += financedOf(application)
      out.collected += paidBy.get(application.id) ?? 0
      if (outcome !== 'closed') out.overdue += progressOf(application, payments, today).overdue
    }
  }
  return out
}

/** A share in whole percent, 0 when there is nothing to divide by. */
export const percentOf = (part: number, whole: number) =>
  whole ? Math.round((part / whole) * 100) : 0
