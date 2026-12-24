import { afterEach, describe, expect, it, vi } from 'vitest'
import { AccessDenied, checkVersion, downloadPack } from '../src/data/cloud'
import { MAX_PACK_BYTES } from '../src/data/schema'

const version = 'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad'
const manifest = { version, size: 3 }

afterEach(() => vi.unstubAllGlobals())

describe('私有攻略下载', () => {
  it('不将授权放入链接、缓存或重定向', async () => {
    const mock = vi.fn().mockResolvedValue(Response.json(manifest))
    vi.stubGlobal('fetch', mock)
    expect(await checkVersion('sample-secret')).toEqual(manifest)
    const [url, options] = mock.mock.calls[0]
    expect(url).not.toContain('sample-secret')
    expect(options).toMatchObject({ redirect: 'error', cache: 'no-store', credentials: 'omit' })
  })
  it('识别无效授权和过大文件', async () => {
    vi.stubGlobal('fetch', async () => new Response(null, { status: 401 }))
    await expect(checkVersion('bad')).rejects.toThrow(AccessDenied)
    vi.stubGlobal('fetch', async () => Response.json({ version, size: MAX_PACK_BYTES + 1 }))
    await expect(checkVersion('test')).rejects.toThrow()
  })
  it.each(['ab','abcd','abd'])('拒绝长度或内容不一致的下载 %s', async body => {
    vi.stubGlobal('fetch', async () => new Response(body))
    await expect(downloadPack('test', manifest, () => {})).rejects.toThrow()
  })
  it('完整文件交给现有导入程序', async () => {
    vi.stubGlobal('fetch', async () => new Response('abc'))
    const progress = vi.fn()
    expect(await (await downloadPack('test', manifest, progress)).text()).toBe('abc')
    expect(progress).toHaveBeenLastCalledWith(100)
  })
})
