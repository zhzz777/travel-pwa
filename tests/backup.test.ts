import 'fake-indexeddb/auto'
import { afterEach, describe, expect, it } from 'vitest'
import { createUserBackup, parseUserBackup, previewUserBackup, readBackupFile, restoreUserBackup } from '../src/data/backup'
import { CITY_ID, TravelDatabase } from '../src/data/db'
import { storePack } from '../src/data/importer'
import { addPlaceToPlan, byPlanOrder, movePlanEntry, removePlanEntry, savePlaceNote, setSavedStatus, toggleSaved } from '../src/data/personal'
import type { Pack } from '../src/data/schema'

const date = '2026-12-23'
const otherDate = '2026-12-24'
const alpha = 'test-alpha'
const beta = 'test-beta'
const gamma = 'test-gamma'
const databases: TravelDatabase[] = []
function database() {
  const instance = new TravelDatabase('travel-backup-test-' + crypto.randomUUID())
  databases.push(instance)
  return instance
}
afterEach(async () => {
  await Promise.all(databases.splice(0).map((item) => item.delete()))
})

const planOrder = async (db: TravelDatabase, day = date) =>
  (await db.plans.where('[cityId+date]').equals([CITY_ID, day]).toArray()).sort(byPlanOrder).map((entry) => entry.placeId)

const pack: Pack = {
  schemaVersion: 1, cityId: CITY_ID, guides: [], sections: [], photos: [], routes: [],
  places: [alpha, beta].map((id) => ({
    id, name: id, category: 'sight', summary: '', guideIds: [], photoIds: [],
    status: 'pending', address: null, coord: null, checkedAt: null,
  })),
}

async function fixture(db: TravelDatabase) {
  for (const id of [alpha, beta]) {
    await toggleSaved(id, db)
    await addPlaceToPlan(id, date, db)
  }
  await setSavedStatus(alpha, 'visited', db)
  await savePlaceNote(alpha, '测试备注', db)
  await movePlanEntry((await db.plans.where('cityId').equals(CITY_ID).toArray())
    .find((row) => row.placeId === beta)!.id, -1, db)
  await db.locationOverrides.add({
    cityId: CITY_ID, placeId: alpha, originalName: alpha, poiName: '测试候选',
    address: '测试路', coord: [120.1, 36.1], checkedAt: date,
  })
}

describe('T08 个人资料与备份', () => {
  it('新旧批次、重连和恢复到新库后保留顺序、状态、备注与核对结果', async () => {
    const source = database()
    await storePack(source, pack, () => undefined)
    await fixture(source)
    await storePack(source, pack, () => undefined)
    source.close()
    await source.open()
    expect(await planOrder(source)).toEqual([beta, alpha])
    const backup = await createUserBackup(source)
    expect(Object.keys(backup).sort()).toEqual(
      ['version', 'city', 'exportedAt', 'saved', 'notes', 'plans', 'locationOverrides'].sort(),
    )
    const destination = database()
    const preview = await previewUserBackup(backup, destination)
    expect(preview.conflicts).toEqual([])
    await restoreUserBackup(preview, 'local', destination)
    expect(await planOrder(destination)).toEqual([beta, alpha])
    expect(await destination.saved.get([CITY_ID, alpha])).toMatchObject({ status: 'visited' })
    expect((await destination.notes.get([CITY_ID, alpha]))?.text).toBe('测试备注')
    expect((await destination.locationOverrides.get([CITY_ID, alpha]))?.coord).toEqual([120.1, 36.1])
    expect(await destination.meta.count()).toBe(0)
  })

  it('备份顺序优先时保留本机独有的地点和其他日期', async () => {
    const source = database()
    await fixture(source)
    const local = database()
    for (const id of [alpha, gamma]) await addPlaceToPlan(id, date, local)
    await addPlaceToPlan(gamma, otherDate, local)
    await toggleSaved(alpha, local)
    await savePlaceNote(alpha, '原本的备注', local)
    const preview = await previewUserBackup(await createUserBackup(source), local)
    expect(preview.conflicts.map(({ kind }) => kind)).toEqual(['saved', 'notes', 'plans'])
    await restoreUserBackup(preview, 'backup', local)
    expect(await planOrder(local)).toEqual([beta, alpha, gamma])
    expect(await planOrder(local, otherDate)).toEqual([gamma])
    expect((await local.notes.get([CITY_ID, alpha]))?.text).toBe('测试备注')
  })

  it('预览过期时拒绝写入，选择本机版本时合并独有记录', async () => {
    const source = database()
    await fixture(source)
    const local = database()
    await addPlaceToPlan(alpha, date, local)
    const backup = await createUserBackup(source)
    const stale = await previewUserBackup(backup, local)
    await savePlaceNote(alpha, '预览后修改', local)
    await expect(restoreUserBackup(stale, 'backup', local)).rejects.toThrow('已变更')
    expect(await local.saved.count()).toBe(0)
    const preview = await previewUserBackup(backup, local)
    await restoreUserBackup(preview, 'local', local)
    expect((await local.notes.get([CITY_ID, alpha]))?.text).toBe('预览后修改')
    expect(await planOrder(local)).toEqual([alpha, beta])
    const first = (await local.plans.toArray()).find((row) => row.placeId === alpha)!
    await movePlanEntry(first.id, -1, local)
    expect(await planOrder(local)).toEqual([alpha, beta])
    await removePlanEntry(first.id, local)
    expect(await planOrder(local)).toEqual([beta])
  })

  it('验证异常格式并回滚没有完整写入的恢复事务', async () => {
    const source = database()
    await fixture(source)
    const backup = await createUserBackup(source)
    await expect(readBackupFile(new Blob(['{']))).rejects.toThrow('无法读取')
    expect(() => parseUserBackup({ ...backup, plans: [backup.plans[0], backup.plans[0]] })).toThrow('重复')
    expect(() => parseUserBackup({ ...backup, photos: [] })).toThrow('格式')
    const local = database()
    const preview = await previewUserBackup(backup, local)
    local.locationOverrides.hook('creating', () => { throw new Error('模拟写入失败') })
    await expect(restoreUserBackup(preview, 'backup', local)).rejects.toThrow('模拟写入失败')
    expect(await local.saved.count()).toBe(0)
    expect(await local.notes.count()).toBe(0)
    expect(await local.plans.count()).toBe(0)
  })

  it('恢复多分店的核对结果并拒绝重复分店标识', async () => {
    const source = database()
    await fixture(source)
    const backup = await createUserBackup(source)
    const branch = { label: '海边店', address: '海边路 1 号', coord: [120.3, 36.07] }
    const entry = { ...backup.locationOverrides[0], branchLabel: '市区店', branches: [branch] }
    const parsed = parseUserBackup({ ...backup, locationOverrides: [entry] })
    const local = database()
    await restoreUserBackup(await previewUserBackup(parsed, local), 'backup', local)
    expect((await createUserBackup(local)).locationOverrides).toEqual([entry])
    expect(() => parseUserBackup({ ...backup, locationOverrides: [{ ...entry, branchLabel: branch.label }] })).toThrow('重复')
  })
})
