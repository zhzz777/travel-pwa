import { describe, expect, it } from 'vitest'
import { canNavigate } from '../src/map/navigation'

// 仅用于测试坐标格式，无对应攻略地点。
const testCoordinates = [10, 20] as const

describe('地点导航资格', () => {
  it('禁止待核对地点导航，即使意外带有坐标', () => {
    expect(canNavigate({ status: 'pending', coord: null })).toBe(false)
    expect(canNavigate({ status: 'pending', coord: testCoordinates })).toBe(false)
  })

  it('允许已核对且有合法坐标的地点导航', () => {
    expect(canNavigate({ status: 'verified', coord: testCoordinates })).toBe(true)
  })

  it('拒绝已核对但坐标缺失或无效的地点', () => {
    expect(canNavigate({ status: 'verified', coord: null })).toBe(false)
    expect(canNavigate({ status: 'verified', coord: [NaN, 20] })).toBe(false)
    expect(canNavigate({ status: 'verified', coord: [10, 91] })).toBe(false)
  })
})
