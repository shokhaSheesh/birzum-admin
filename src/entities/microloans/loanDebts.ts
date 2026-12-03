import { useEffect } from 'react'
import { hardAfterDays, useHardAfterDays } from '@/entities/collections/collectionSettings'
import {
  closedFile,
  operatorsOf,
  reopenedFile,
  stagedBy,
  statusAfterCall,
  SYSTEM_ACTOR,
  withHardSamples,
  type DebtCase,
  type DebtStatus,
  type StatusChange,
} from '@/entities/collections/debtCases'
import { loanClientsStore } from '@/entities/microloans/loanClients'
import { loanContactsStore } from '@/entities/microloans/loanContacts'
import { lateOf, loansStore, type Loan } from '@/entities/microloans/loans'
import type { Brand } from '@/shared/config/workspaces'
import { addDays, startOfDay } from '@/shared/lib/dates'
import { createStore } from '@/shared/lib/createStore'

/**
 * The collectors' file on one late loan of Fortuna or Vodiy: the same statuses, stages (Soft calls,
 * Hard field visits) and rules as Birzum's Qarzdorlar, with the brand's own Hard threshold. The system opens it when a payment is missed, closes it when nothing is late
 * any more, and reopens the same file if the loan goes late again. `clientId` is the borrower's
 * client id in the brand (`fortuna-<passport>`).
 */
export type LoanDebt = DebtCase & { brand: Brand }

const clientIdOf = (loan: Loan) => `${loan.brand}-${loan.borrower.passport}`

function synced(files: LoanDebt[], loans: Loan[], today: Date) {
  let changed = false
  const byId = new Map(files.map((item) => [item.id, item]))
  const next = [...files]
  for (const loan of loans) {
    const late = lateOf(loan, today).amount > 0
    const file = byId.get(loan.id)
    if (late) {
      if (!file) {
        changed = true
        next.push({
          id: loan.id,
          brand: loan.brand,
          clientId: clientIdOf(loan),
          status: 'new',
          history: [{ at: loan.overdueSince ?? today, by: SYSTEM_ACTOR, to: 'new' }],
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
  return changed ? next : files
}

// Sample files: one for every late loan, where the last call left it, operators spread over the
// brand's collectors, and a few repaid ones closed. Replace with the API.
function seed(): LoanDebt[] {
  const today = new Date()
  const loans = loansStore.getAll()
  const contacts = loanContactsStore.getAll()
  const start = startOfDay(today)
  const files = synced([], loans, today).map((file, i): LoanDebt => {
    const operators = operatorsOf(file.brand)
    const call = contacts.find((c) => c.loanId === file.id && c.channel === 'call')
    const operator =
      i % 3 === 2 ? undefined : operators[(i - Math.floor(i / 3)) % Math.max(1, operators.length)]
    let status: DebtStatus = 'new'
    if (call?.result) status = statusAfterCall(call.result, 'new')
    else if (i % 5 === 1)
      status = (['firstCall', 'repeatCall', 'court', 'phoneOff'] as const)[i % 4]
    const history: StatusChange[] = [...file.history]
    if (status !== 'new')
      history.push({
        at: call?.at ?? addDays(file.history[0].at, 2),
        by: call?.by ?? operator?.name ?? 'Dilshod Karimov',
        from: 'new',
        to: status,
      })
    return {
      ...file,
      status,
      operatorId: operator?.id,
      history,
      nextCall:
        status === 'new' || status === 'court'
          ? undefined
          : {
              at:
                i % 3 === 0
                  ? new Date(addDays(start, -1).getTime() + (10 + (i % 8)) * 3_600_000)
                  : i % 3 === 1
                    ? new Date(today.getTime() + (1 + (i % 3)) * 3_600_000)
                    : new Date(addDays(start, 1).getTime() + (10 + (i % 8)) * 3_600_000),
            },
    }
  })
  // A few loans that were late and are paid up now
  for (const brand of ['fortuna', 'vodiy'] as const) {
    const operators = operatorsOf(brand)
    loans
      .filter((loan) => loan.brand === brand && !loan.overdueSince && loan.paidCount > 1)
      .slice(0, 2)
      .forEach((loan, i) => {
        const paidAt = loan.paidOn[loan.paidCount] ?? addDays(today, -10)
        const opened = addDays(paidAt, -9 - i * 4)
        files.push({
          id: loan.id,
          brand,
          clientId: clientIdOf(loan),
          status: 'closed',
          operatorId: operators[0]?.id,
          history: [
            { at: opened, by: SYSTEM_ACTOR, to: 'new' },
            {
              at: addDays(opened, 1),
              by: operators[0]?.name ?? 'Dilshod Karimov',
              from: 'new',
              to: 'promised',
              comment: 'Hafta oxirigacha toʻlashini aytdi.',
            },
            { at: paidAt, by: SYSTEM_ACTOR, from: 'promised', to: 'closed' },
          ],
        })
      })
  }
  return files
}

/** Each brand's Soft → Hard moves, by its own threshold and the day each loan went late. */
function staged(files: LoanDebt[], loans: Loan[], today: Date, days: Record<Brand, number>) {
  const byId = new Map(loans.map((loan) => [loan.id, loan]))
  let out = files
  for (const brand of ['fortuna', 'vodiy'] as const) {
    const own = out.filter((file) => file.brand === brand)
    const moved = stagedBy(own, today, days[brand], (file) => byId.get(file.id)?.overdueSince)
    if (moved !== own) {
      const map = new Map(moved.map((file) => [file.id, file]))
      out = out.map((file) => map.get(file.id) ?? file)
    }
  }
  return out
}

function seeded() {
  const today = new Date()
  const loans = loansStore.getAll()
  const clients = new Map(loanClientsStore.getAll().map((client) => [client.id, client]))
  const files = staged(seed(), loans, today, {
    fortuna: hardAfterDays('fortuna'),
    vodiy: hardAfterDays('vodiy'),
  })
  const addressOf = (file: LoanDebt) => clients.get(file.clientId)?.address ?? '—'
  return (['fortuna', 'vodiy'] as const).flatMap((brand) =>
    withHardSamples(
      files.filter((file) => file.brand === brand),
      today,
      operatorsOf(brand),
      addressOf,
    ),
  )
}

export const loanDebtsStore = createStore<LoanDebt>(seeded())

/**
 * The system's opening, closing and Soft → Hard moves, run whenever the loans or a brand's Hard
 * threshold change.
 */
export function useSyncedLoanDebts(today: Date) {
  const loans = loansStore.useAll()
  const files = loanDebtsStore.useAll()
  const fortuna = useHardAfterDays('fortuna')
  const vodiy = useHardAfterDays('vodiy')
  useEffect(() => {
    const current = loanDebtsStore.getAll()
    const next = staged(synced(current, loans, today), loans, today, { fortuna, vodiy })
    if (next !== current) loanDebtsStore.replaceAll(next)
  }, [loans, today, fortuna, vodiy])
  return files
}
