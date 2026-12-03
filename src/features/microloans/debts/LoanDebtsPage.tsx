import { Settings2 } from 'lucide-react'
import { useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { adminsStore } from '@/entities/admins/admins'
import { useHardAfterDays } from '@/entities/collections/collectionSettings'
import {
  operatorsOf,
  stageOf,
  type DebtStage,
  type DebtStatus,
  type HardStatus,
} from '@/entities/collections/debtCases'
import { loanProductsStore } from '@/entities/microloans/products'
import { useAdmin } from '@/entities/session/session'
import { brandPath, type Brand } from '@/shared/config/workspaces'
import { useI18n } from '@/shared/i18n/useI18n'
import { Button } from '@/shared/ui/Button'
import { UnderlineTabs } from '@/shared/ui/UnderlineTabs'
import { DebtCallModal, DebtStatusModal } from '@/features/debts/components/DebtDialogs'
import { DebtsView } from '@/features/debts/components/DebtsView'
import {
  HardSettingsModal,
  HardStatusModal,
  VisitModal,
} from '@/features/debts/components/HardDialogs'
import { HardView } from '@/features/debts/components/HardView'
import type { BoardRow } from '@/features/debts/lib/board'
import { loanTarget, peopleOf, saveLoanCall, toLoanBoardRow, useLoanDebtRows } from './rows'

/**
 * Fortuna's or Vodiy's Qarzdorlar: one card per late loan, in the same two stages as Birzum's.
 * Soft collection is the operators' calls (the form also asks who picked up: the borrower or one
 * of their contacts); from the brand's own number of days late a loan moves to Hard collection,
 * where a field collector visits the borrower.
 */
export function LoanDebtsPage({ brand }: { brand: Brand }) {
  const { t } = useI18n()
  const admin = useAdmin()
  const [params, setParams] = useSearchParams()
  const stage: DebtStage = params.get('stage') === 'hard' ? 'hard' : 'soft'
  const [today] = useState(() => new Date())
  const rows = useLoanDebtRows(brand, today)
  const hardDays = useHardAfterDays(brand)
  const products = loanProductsStore.useAll().filter((item) => item.brand === brand)
  const me = adminsStore.useAll().find((item) => item.name === admin?.name)
  const [moving, setMoving] = useState<{ row: BoardRow; to: DebtStatus } | null>(null)
  const [movingHard, setMovingHard] = useState<{ row: BoardRow; to: HardStatus } | null>(null)
  const [calling, setCalling] = useState<BoardRow | null>(null)
  const [visiting, setVisiting] = useState<BoardRow | null>(null)
  const [settings, setSettings] = useState(false)

  const board = rows.map((row) => toLoanBoardRow(brand, row))
  const soft = board.filter((row) => stageOf(row.file) === 'soft')
  const hard = board.filter((row) => stageOf(row.file) === 'hard')
  const openCount = (list: BoardRow[]) => list.filter((row) => row.file.status !== 'closed').length
  const callingRow = calling && rows.find((row) => row.file.id === calling.file.id)
  const target = (row: BoardRow) => loanTarget(brand, row.name, row.file.id)

  const groups = products.map((item) => ({ value: item.id, label: item.name }))
  const operators = operatorsOf(brand)
  const tabs = (
    <UnderlineTabs
      label={t('nav.debts')}
      options={[
        { value: 'soft' as const, label: t('hard.stage.soft'), count: openCount(soft) },
        { value: 'hard' as const, label: t('hard.stage.hard'), count: openCount(hard) },
      ]}
      value={stage}
      onChange={(value) => setParams(value === 'hard' ? { stage: 'hard' } : {}, { replace: true })}
    />
  )
  const actions = (
    <Button size="sm" variant="secondary" onClick={() => setSettings(true)}>
      <Settings2 size={18} />
      {t('hard.settings.button', { days: String(hardDays) })}
    </Button>
  )

  return (
    <>
      {stage === 'soft' ? (
        <DebtsView
          title={t('nav.debts')}
          rows={soft}
          today={today}
          groups={groups}
          groupLabel={t('planFact.col.product')}
          groupAll={t('planFact.allProducts')}
          operators={operators}
          meId={me?.id}
          searchPlaceholder={t('debts.searchLoan')}
          onMove={(row, to) => setMoving({ row, to })}
          onCall={setCalling}
          actions={actions}
          tabs={tabs}
        />
      ) : (
        <HardView
          title={t('nav.debts')}
          rows={hard}
          groups={groups}
          groupLabel={t('planFact.col.product')}
          groupAll={t('planFact.allProducts')}
          searchPlaceholder={t('debts.searchLoan')}
          collectors={operators}
          meId={me?.id}
          hardDays={hardDays}
          onMove={(row, to) => setMovingHard({ row, to })}
          onVisit={setVisiting}
          actions={actions}
          tabs={tabs}
        />
      )}
      {moving && (
        <DebtStatusModal
          file={moving.row.file}
          target={target(moving.row)}
          to={moving.to}
          onClose={() => setMoving(null)}
        />
      )}
      {movingHard && (
        <HardStatusModal
          file={movingHard.row.file}
          target={target(movingHard.row)}
          to={movingHard.to}
          onClose={() => setMovingHard(null)}
        />
      )}
      {calling && callingRow && (
        <DebtCallModal
          file={calling.file}
          target={target(calling)}
          others={board
            .filter(
              (item) =>
                item.personKey === calling.personKey &&
                item.file.id !== calling.file.id &&
                item.file.status !== 'closed',
            )
            .map((item) => ({ file: item.file, href: item.href }))}
          people={peopleOf(callingRow, t('debts.whom.borrower'), (r) => t(`relation.${r}`))}
          onSave={saveLoanCall}
          onClose={() => setCalling(null)}
        />
      )}
      {visiting && (
        <VisitModal
          file={visiting.file}
          target={target(visiting)}
          homeAddress={rows.find((row) => row.file.id === visiting.file.id)?.client?.address ?? ''}
          onClose={() => setVisiting(null)}
        />
      )}
      {settings && (
        <HardSettingsModal
          workspace={brand}
          section="mlOverdue"
          href={`${brandPath(brand, 'debts')}?stage=hard`}
          onClose={() => setSettings(false)}
        />
      )}
    </>
  )
}
