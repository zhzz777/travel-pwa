import { readdir, readFile } from 'node:fs/promises'
import { relative, resolve, sep } from 'node:path'
import assert from 'node:assert/strict'

// 可修改参数：从构建输出确认实际部署前缀。与 Vite base 和仓库名保持一致。
const BASE_PATH = '/travel-pwa/'
const root = resolve(process.argv[2] ?? 'dist')
const publicFiles = new Set([
  'qingdao-sail.svg', 'qingdao-sail-180.png', 'qingdao-sail-192.png', 'qingdao-sail-512.png',
  'index.html', 'manifest.webmanifest', 'sw.js', 'travel.svg',
  'apple-touch-icon.png', 'pwa-192.png', 'pwa-512.png',
])
const generatedFile = /^(?:assets\/[\w.-]+\.(?:js|css|svg|png|woff2)|workbox-[a-f0-9]+\.js)$/

async function list(directory) {
  const files = []
  for (const entry of await readdir(directory, { withFileTypes: true })) {
    const absolute = resolve(directory, entry.name)
    const name = relative(root, absolute).split(sep).join('/')
    assert(!entry.isSymbolicLink(), '发布目录不能包含符号链接：' + name)
    if (entry.isDirectory()) files.push(...await list(absolute))
    else {
      assert(entry.isFile(), '发布目录包含非普通文件：' + name)
      assert(publicFiles.has(name) || generatedFile.test(name), '构建产物包含预期之外的文件：' + name)
      files.push(name)
    }
  }
  return files
}

const files = await list(root)
for (const name of publicFiles) assert(files.includes(name), '缺少发布文件：' + name)

const page = await readFile(resolve(root, 'index.html'), 'utf8')
const manifest = JSON.parse(await readFile(resolve(root, 'manifest.webmanifest'), 'utf8'))
for (const key of ['id', 'scope', 'start_url']) {
  assert.equal(manifest[key], BASE_PATH, 'manifest 路径不符合 Pages 项目地址')
}
assert.equal(manifest.display, 'standalone')
const urls = [...page.matchAll(/(?:src|href)="([^"]+)"/g)].map(([, url]) => url)
assert(urls.some((url) => url.includes('/assets/')), '发布入口缺少应用资源')
assert(urls.includes(BASE_PATH + 'manifest.webmanifest'), '发布入口缺少 manifest')
for (const url of urls) {
  assert(url.startsWith(BASE_PATH), '入口资源超出 Pages 站点范围')
  assert(files.includes(url.slice(BASE_PATH.length)), '入口资源文件缺失')
}

const forbiddenText = [
  /xsec_token=/i,
  /(?:^|\W)AMAP_SECURITY_CODE(?:\W|$)/,
  /securityJsCode\s*:\s*["'][A-Za-z0-9_-]+/,
  /-----BEGIN (?:[A-Z ]+ )?PRIVATE KEY-----/,
  /\b(?:gh[pousr]_[A-Za-z0-9]{30,}|github_pat_[A-Za-z0-9_]{22,})\b/,
]
for (const file of files.filter((name) => /\.(?:js|html|webmanifest)$/.test(name))) {
  const content = await readFile(resolve(root, file), 'utf8')
  // 只报文件位置，绝不打印匹配到的敏感文本。
  assert(forbiddenText.every((pattern) => !pattern.test(content)), '发布文件中发现敏感字段或令牌：' + file)
}
console.log('Pages 发布包检查通过，' + files.length + ' 个公开文件，入口位于 ' + BASE_PATH)
