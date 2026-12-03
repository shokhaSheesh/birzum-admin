import {
  AUTO_HARD_STATUSES,
  AUTO_STATUSES,
  DEBT_STATUSES,
  DEBT_TONES,
  HARD_STATUSES,
  HARD_TONES,
  type DebtStatus,
  type HardStatus,
} from '@/entities/collections/debtCases'
import type { BoardRow } from './board'
import type { NextCallState } from './rows'

type Tone = 'success' | 'warning' | 'danger' | 'info' | 'neutral'

/**
 * Which columns the board has and what each card shows at its foot: Soft collection's call
 * statuses with the next call and the operator, or Hard collection's visit statuses with the
 * next visit and the field collector.
 */
export type BoardKind<S extends string> = {
  statuses: readonly S[]
  auto: readonly S[]
  statusOf: (row: BoardRow) => S
  tones: Record<S, Tone>
  /** The translation key prefix of the column names, e.g. `debts.status`. */
  labels: string
  next: (row: BoardRow) => { at: Date; state: NextCallState; icon: 'call' | 'visit' } | undefined
  person: (row: BoardRow) => string | undefined
  personNone: string
}

export const SOFT_BOARD: BoardKind<DebtStatus> = {
  statuses: DEBT_STATUSES,
  auto: AUTO_STATUSES,
  statusOf: (row) => row.file.status,
  tones: DEBT_TONES,
  labels: 'debts.status',
  next: (row) =>
    row.file.nextCall && row.nextCallState !== 'none'
      ? { at: row.file.nextCall.at, state: row.nextCallState, icon: 'call' }
      : undefined,
  person: (row) => row.operatorName,
  personNone: 'debts.operator.none',
}

export const HARD_BOARD: BoardKind<HardStatus> = {
  statuses: HARD_STATUSES,
  auto: AUTO_HARD_STATUSES,
  statusOf: (row) => row.file.hardStatus ?? 'handed',
  tones: HARD_TONES,
  labels: 'hard.status',
  next: (row) =>
    row.file.nextVisit && row.nextVisitState && row.nextVisitState !== 'none'
      ? { at: row.file.nextVisit.at, state: row.nextVisitState, icon: 'visit' }
      : undefined,
  person: (row) => row.collectorName,
  personNone: 'hard.collector.none',
}
