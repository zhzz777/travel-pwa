import { describe, expect, it } from 'vitest'
import { trustedSourceUrl } from '../src/data/sourceLinks'

describe('攻略原帖链接', () => {
  it('仅允许支持的 HTTPS 域名', () => {
    expect(trustedSourceUrl('https://www.xiaohongshu.com/explore/example')).toBe('https://www.xiaohongshu.com/explore/example')
    expect(trustedSourceUrl('https://xhslink.com/example')).toBe('https://xhslink.com/example')
  })
  it('将相对链接、锚点和其他来源视为普通文字', () => {
    for (const url of ['./index.md', '#section', 'https://example.test/', 'http://xhslink.com/']) {
      expect(trustedSourceUrl(url)).toBe('')
    }
  })
})
