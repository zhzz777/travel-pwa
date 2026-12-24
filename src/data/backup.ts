import { z } from 'zod'
import { CITY_ID, db } from './db'
import type { PlaceReference, PlanEntry } from './db'
import { byPlanOrder, NOTE_LIMIT, personalTables, readPersonalRows } from './personal'
import type { PersonalRows } from './personal'
import { qingdaoCoord } from './schema'

// 可修改参数：备份仅含个人记录，限制文件大小以避免误导入完整攻略包。
const MAX_BACKUP_BYTES = 2 * 1024 * 1024
const identifier = z.string().min(1).max(256)
const reference = { cityId: z.literal(CITY_ID), placeId: identifier }
const branchLabel = z.string().trim().min(1).max(80)
const backupSchema = z.strictObject({
  version: z.literal(1),
  city: z.literal(CITY_ID),
  exportedAt: z.iso.datetime(),
  saved: z.array(z.strictObject({ ...reference, status: z.enum(['saved', 'visited']) })),
  notes: z.array(z.strictObject({ ...reference, text: z.string().max(NOTE_LIMIT) })),
  plans: z.array(z.strictObject({
    ...reference, id: identifier, date: z.iso.date(), order: z.number().int().nonnegative(),
  })),
  locationOverrides: z.array(z.strictObject({
    ...reference, originalName: z.string().trim().min(1), poiName: z.string().trim().min(1),
    address: z.string().trim().min(1), coord: qingdaoCoord, checkedAt: z.iso.date(),
    branchLabel: branchLabel.optional(),
    branches: z.array(z.strictObject({ label: branchLabel, address: z.string().trim().min(1), coord: qingdaoCoord })).optional(),
  })),
})

export type UserBackup = z.infer<typeof backupSchema>
export type BackupChoice = 'local' | 'backup'
export type BackupConflict = { kind: 'saved' | 'notes' | 'plans' | 'locationOverrides'; key: string }
export type BackupPreview = { backup: UserBackup; conflicts: BackupConflict[]; revision: string }

function ensureUnique(keys: string[]) {
  if (new Set(keys).size !== keys.length) throw new Error('备份中有重复记录。')
}

export function parseUserBackup(value: unknown): UserBackup {
  const result = backupSchema.safeParse(value)
  if (!result.success) throw new Error('备份格式、版本或城市不符合要求。请选择本应用导出的个人备份。')
  const backup = result.data
  for (const key of ['saved', 'notes', 'locationOverrides'] as const) {
    ensureUnique(backup[key].map((row) => row.placeId))
  }
  ensureUnique(backup.plans.map((row) => row.id))
  ensureUnique(backup.plans.map((row) => JSON.stringify([row.date, row.placeId])))
  for (const row of backup.locationOverrides) {
    if (!row.branches?.length) continue
    if (!row.branchLabel) throw new Error('有多个门店时需要标明主门店。')
    ensureUnique([row.branchLabel, ...row.branches.map((branch) => branch.label)])
  }
  return backup
}

export async function readBackupFile(file: Blob) {
  if (!file.size || file.size > MAX_BACKUP_BYTES) throw new Error('请选择不超过 2 MiB 的个人备份。')
  let raw: unknown
  try { raw = JSON.parse(await file.text()) }
  catch { throw new Error('无法读取该文件，请选择个人备份 JSON。') }
  return parseUserBackup(raw)
}

export async function createUserBackup(database = db) {
  const raw = await database.transaction('r', personalTables(database), () => readPersonalRows(database))
  // 严格校验导出字段，避免把攻略、照片或非预期字段混入备份。
  return parseUserBackup({ version: 1, city: CITY_ID, exportedAt: new Date().toISOString(), ...raw })
}

function plansByDay(plans: PlanEntry[]) {
  const days = new Map<string, PlanEntry[]>()
  for (const entry of plans) {
    const existing = days.get(entry.date) ?? []
    existing.push(entry)
    days.set(entry.date, existing)
  }
  for (const day of days.values()) day.sort(byPlanOrder)
  return days
}

type PlaceRecordKind = 'saved' | 'notes' | 'locationOverrides'

function placePayload(row: PersonalRows[PlaceRecordKind][number]) {
  const copy: Record<string, unknown> = { ...row }
  delete copy.placeId
  delete copy.cityId
  return JSON.stringify(Object.entries(copy).sort(([a], [b]) => a.localeCompare(b)))
}

function placeConflicts<K extends PlaceRecordKind>(kind: K, local: PersonalRows[K], backup: UserBackup[K]) {
  const byPlace = new Map(local.map((row) => [row.placeId, placePayload(row)]))
  return backup.filter((row) => byPlace.has(row.placeId) && byPlace.get(row.placeId) !== placePayload(row))
    .map((row) => ({ kind, key: row.placeId }))
}

function summarize(local: PersonalRows, backup: UserBackup): BackupConflict[] {
  const days = plansByDay(local.plans)
  const planConflicts: BackupConflict[] = []
  for (const [date, incoming] of plansByDay(backup.plans)) {
    const previous = days.get(date)
    if (previous && JSON.stringify(previous.map((row) => row.placeId)) !== JSON.stringify(incoming.map((row) => row.placeId))) {
      planConflicts.push({ kind: 'plans', key: date })
    }
  }
  return [
    ...placeConflicts('saved', local.saved, backup.saved),
    ...placeConflicts('notes', local.notes, backup.notes),
    ...planConflicts,
    ...placeConflicts('locationOverrides', local.locationOverrides, backup.locationOverrides),
  ]
}

export async function previewUserBackup(backup: UserBackup, database = db): Promise<BackupPreview> {
  const local = await database.transaction('r', personalTables(database), () => readPersonalRows(database))
  return { backup, conflicts: summarize(local, backup), revision: JSON.stringify(local) }
}

function chooseIncoming<T extends PlaceReference>(local: T[], incoming: T[], choice: BackupChoice) {
  if (choice === 'backup') return incoming
  const localIds = new Set(local.map((row) => row.placeId))
  return incoming.filter((row) => !localIds.has(row.placeId))
}

function mergeDayPlans(local: PlanEntry[], imported: PlanEntry[], choice: BackupChoice, occupied: Map<string, PlanEntry>) {
  const localIds = new Map(local.map((row) => [row.placeId, row.id]))
  const preferred = choice === 'local' ? local : imported
  const supplementary = choice === 'local' ? imported : local
  const seen = new Set<string>()
  return [...preferred, ...supplementary].filter((row) => {
    if (seen.has(row.placeId)) return false
    seen.add(row.placeId)
    return true
  }).map((row, order) => {
    let id = localIds.get(row.placeId) ?? row.id
    const existing = occupied.get(id)
    if (existing && (existing.date !== row.date || existing.placeId !== row.placeId)) {
      // 来自另一设备的同名内部 ID 不能覆盖本机其他日期的条目。
      do { id = Array.from(crypto.getRandomValues(new Uint32Array(4))).join('-') }
      while (occupied.has(id))
    }
    const next = { ...row, id, order }
    occupied.set(id, next)
    return next
  })
}

export class StaleBackupPreview extends Error {
  override name = 'StaleBackupPreview'
}

export async function restoreUserBackup(preview: BackupPreview, choice: BackupChoice, database = db) {
  const backup = parseUserBackup(preview.backup)
  await database.transaction('rw', personalTables(database), async () => {
    const local = await readPersonalRows(database)
    // 预览后若有其他操作或标签页修改资料，必须重新确认。
    if (JSON.stringify(local) !== preview.revision) throw new StaleBackupPreview('个人资料已变更，请重新确认更新后的预览。')
    const localDays = plansByDay(local.plans)
    const occupied = new Map(local.plans.map((row) => [row.id, row]))
    const plans = [...plansByDay(backup.plans)].flatMap(([date, day]) =>
      mergeDayPlans(localDays.get(date) ?? [], day, choice, occupied),
    )

    // 只合并个人表，不替换攻略批次。保留未出现在备份中的地点和日期。
    await database.saved.bulkPut(chooseIncoming(local.saved, backup.saved, choice))
    await database.notes.bulkPut(chooseIncoming(local.notes, backup.notes, choice))
    await database.locationOverrides.bulkPut(chooseIncoming(local.locationOverrides, backup.locationOverrides, choice))
    await database.plans.bulkPut(plans)
  })
}
