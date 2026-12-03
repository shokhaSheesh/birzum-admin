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
import { merchantsStore } from '@/entities/merchants/merchants'
import { useAdmin } from '@/entities/session/session'
import { useI18n } from '@/shared/i18n/useI18n'
import { Button } from '@/shared/ui/Button'
import { UnderlineTabs } from '@/shared/ui/UnderlineTabs'
import { DebtCallModal, DebtStatusModal } from '../components/DebtDialogs'
import { DebtsView } from '../components/DebtsView'
import { HardSettingsModal, HardStatusModal, VisitModal } from '../components/HardDialogs'
import { HardView } from '../components/HardView'
import type { BoardRow } from '../lib/board'
import { birzumTarget, saveBirzumCall, toBoardRow, useDebtRows } from '../lib/rows'

/**
 * Birzum's Qarzdorlar: one card per late nasiya, in two stages. Soft collection is the operators'
 * calls; from the set number of days late a nasiya moves to Hard collection, where a field
 * collector visits the client.
 */
export function DebtsPage() {
  const { t } = useI18n()
  const admin = useAdmin()
  const [params, setParams] = useSearchParams()
  const stage: DebtStage = params.get('stage') === 'hard' ? 'hard' : 'soft'
  const [today] = useState(() => new Date())
  const rows = useDebtRows(today)
  const hardDays = useHardAfterDays()
  const merchants = merchantsStore.useAll()
  const me = adminsStore.useAll().find((item) => item.name === admin?.name)
  const [moving, setMoving] = useState<{ row: BoardRow; to: DebtStatus } | null>(null)
  const [movingHard, setMovingHard] = useState<{ row: BoardRow; to: HardStatus } | null>(null)
  const [calling, setCalling] = useState<BoardRow | null>(null)
  const [visiting, setVisiting] = useState<BoardRow | null>(null)
  const [settings, setSettings] = useState(false)

  const board = rows.map(toBoardRow)
  const soft = board.filter((row) => stageOf(row.file) === 'soft')
  const hard = board.filter((row) => stageOf(row.file) === 'hard')
  const openCount = (list: BoardRow[]) => list.filter((row) => row.file.status !== 'closed').length
  const othersOf = (row: BoardRow) =>
    board
      .filter(
        (item) =>
          item.personKey === row.personKey &&
          item.file.id !== row.file.id &&
          item.file.status !== 'closed',
      )
      .map((item) => ({ file: item.file, href: item.href }))

  const groups = merchants.map((item) => ({ value: item.id, label: item.name }))
  const operators = operatorsOf('birzum')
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
          groupLabel={t('products.col.merchant')}
          groupAll={t('products.allMerchants')}
          operators={operators}
          meId={me?.id}
          searchPlaceholder={t('debts.search')}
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
          target={birzumTarget(moving.row.name, moving.row.file.id)}
          to={moving.to}
          onClose={() => setMoving(null)}
        />
      )}
      {movingHard && (
        <HardStatusModal
          file={movingHard.row.file}
          target={birzumTarget(movingHard.row.name, movingHard.row.file.id)}
          to={movingHard.to}
          onClose={() => setMovingHard(null)}
        />
      )}
      {calling && (
        <DebtCallModal
          file={calling.file}
          target={birzumTarget(calling.name, calling.file.id)}
          others={othersOf(calling)}
          onSave={saveBirzumCall(calling.personKey)}
          onClose={() => setCalling(null)}
        />
      )}
      {visiting && (
        <VisitModal
          file={visiting.file}
          target={birzumTarget(visiting.name, visiting.file.id)}
          homeAddress={rows.find((row) => row.file.id === visiting.file.id)?.client.address ?? ''}
          onClose={() => setVisiting(null)}
        />
      )}
      {settings && <HardSettingsModal onClose={() => setSettings(false)} />}
    </>
  )
}
