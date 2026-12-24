import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'
import { VitePWA } from 'vite-plugin-pwa'

// 可修改参数：与 GitHub Pages 仓库名保持一致，开发和生产共用此路径。
const BASE_PATH = '/travel-pwa/'
const THEME_COLOR = '#f3f8fb'
const navigationScope = new RegExp('^' + BASE_PATH.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '(?:index\\.html)?(?:\\?.*)?$')

export default defineConfig({
  base: BASE_PATH,
  plugins: [
    react(),
    VitePWA({
      scope: BASE_PATH,
      injectRegister: false,
      registerType: 'prompt',
      includeManifestIcons: false,
      manifest: {
        id: BASE_PATH,
        name: '青岛旅行',
        short_name: '青岛旅行',
        description: '随身查看青岛攻略、地点收藏和每日行程。',
        lang: 'zh-CN',
        start_url: BASE_PATH,
        scope: BASE_PATH,
        display: 'standalone',
        theme_color: THEME_COLOR,
        background_color: THEME_COLOR,
        icons: [
          { src: 'qingdao-sail-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'qingdao-sail-512.png', sizes: '512x512', type: 'image/png' },
        ],
      },
      workbox: {
        // 只预缓存入口与本项目的构建文件。无运行时缓存，也不接管其他页面。
        globPatterns: ['index.html', 'assets/*.{js,css,svg,png,woff2}', 'qingdao-sail.svg', 'qingdao-sail-192.png', 'qingdao-sail-512.png', 'qingdao-sail-180.png'],
        navigateFallback: 'index.html',
        navigateFallbackAllowlist: [navigationScope],
        cleanupOutdatedCaches: true,
        clientsClaim: true,
        skipWaiting: false,
      },
    }),
  ],
})
