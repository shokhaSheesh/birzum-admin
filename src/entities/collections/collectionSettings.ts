import type { Workspace } from '@/shared/config/workspaces'
import { createStore } from '@/shared/lib/createStore'

/** One save of the setting, for its history. */
export type SettingChange = { at: Date; by: string; from: number; to: number }

/**
 * A workspace's collection settings, one per workspace (Birzum, Fortuna, Vodiy).
 * `hardAfterDays`: a late nasiya or loan moves from Soft collection (calls) to Hard collection
 * (field visits) by itself on this many days late.
 */
export type CollectionSettings = {
  id: Workspace
  hardAfterDays: number
  history: SettingChange[]
}

export const HARD_DAYS_MIN = 1
export const HARD_DAYS_MAX = 180
export const HARD_DAYS_DEFAULT = 30

export const collectionSettingsStore = createStore<CollectionSettings>([
  { id: 'birzum', hardAfterDays: HARD_DAYS_DEFAULT, history: [] },
  { id: 'fortuna', hardAfterDays: HARD_DAYS_DEFAULT, history: [] },
  { id: 'vodiy', hardAfterDays: HARD_DAYS_DEFAULT, history: [] },
])

/** Days late from which a workspace's debt is in Hard collection. */
export const hardAfterDays = (workspace: Workspace = 'birzum') =>
  collectionSettingsStore.get(workspace)?.hardAfterDays ?? HARD_DAYS_DEFAULT

/** The same, for components that should redraw when it is saved. */
export function useHardAfterDays(workspace: Workspace = 'birzum') {
  const all = collectionSettingsStore.useAll()
  return all.find((item) => item.id === workspace)?.hardAfterDays ?? HARD_DAYS_DEFAULT
}

/** A workspace's settings record, for the settings dialog and its history. */
export function useCollectionSettings(workspace: Workspace = 'birzum') {
  return collectionSettingsStore.useAll().find((item) => item.id === workspace)
}
