const hosts = new Set(['www.xiaohongshu.com', 'xiaohongshu.com', 'xhslink.com', 'www.xhslink.com'])

export function trustedSourceUrl(value: string) {
  try {
    // 仅保留明确支持的原帖域名。相对链接、锚点和其他协议由渲染器转为文字。
    const url = new URL(value)
    if (url.protocol !== 'https:' || url.username || url.password || url.port || !hosts.has(url.hostname)) return ''
    return url.href
  } catch {
    return ''
  }
}
