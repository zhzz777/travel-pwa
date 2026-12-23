# 青岛旅行

个人旅行攻略网页应用，使用 React、TypeScript 和 Vite 开发。

## 本地运行

要求 Node.js 24 和 npm。在 Windows PowerShell 中执行以下命令。

~~~powershell
npm.cmd ci
npm.cmd run dev
~~~

打开终端显示的本地地址。当前应用路径为 /travel-pwa/。开发进度见 [PROGRESS.md](./PROGRESS.md)。

## 验证

~~~powershell
npm.cmd run test
npm.cmd run lint
npm.cmd run build
npm.cmd run check:pages
npm.cmd run preview
~~~

攻略正文、图片和导入包保存在仓库外，通过应用的本地文件选择器导入。

## PWA 安装与离线

使用生产构建和预览验证 Service Worker，本地开发模式不注册离线缓存。GitHub Pages 部署后，在 iPhone 的 Safari 打开项目网址，通过分享菜单选择「添加到主屏幕」，再从主屏幕图标打开和导入攻略。

首次联网时打开应用并导入私人攻略。断网后，可以在已缓存的应用内读攻略和照片，以及修改本机收藏。高德底图和导航需要联网。发现新版时，先保存正在编辑的内容，再点「现在更新」。

## GitHub Pages 发布

1. 在 GitHub 建立空仓库 travel-pwa。普通 GitHub Pages 页面可以由他人访问，部署包只包含应用代码和图标。
2. 在仓库 Settings → Pages 中把 Source 设为 GitHub Actions。工作流在推送 main 或手动触发时运行，检查后仅上传 dist。
3. 如果已有公网 HTTPS 高德代理，在 Settings → Secrets and variables → Actions → Variables 设置 VITE_AMAP_KEY 和 VITE_AMAP_SERVICE_HOST。前者是 Web 端 Key，后者形如 https://proxy.example.com/_AMapService。安全密钥仅由代理持有。托管代理未配置时，两个变量均可留空，图文和列表仍可使用。
4. 推送前核实远程仓库地址、可见性、待上传文件和提交历史。发布成功后，从 Pages 页面复制站点地址。仓库使用默认名称时，网址形如 https://用户名.github.io/travel-pwa/。
5. 使用无痕窗口检查新访客只看到导入引导，可从选项进入虚构演示。应用源码和公开资源由工作流发布，自己的攻略包通过本地文件导入。

参考 [GitHub Pages 发布设置](https://docs.github.com/en/pages/getting-started-with-github-pages/configuring-a-publishing-source-for-your-github-pages-site)与 [Vite 静态部署](https://vite.dev/guide/static-deploy.html#github-pages)。

## iPhone 验收

1. 把 qingdao.private.json 传入自己 iPhone 的「文件」。在 Safari 中打开发布的网址，通过分享菜单使用「添加到主屏幕」，启用「作为网页 App 打开」。保存好网址和 iOS 版本。参考 [Apple 添加主屏幕指南](https://support.apple.com/zh-cn/guide/iphone/iphea86e5236/ios)。
2. 从主屏幕图标启动，再导入私人攻略。联网访问两篇图文并收藏一个地点，确认照片和收藏都能打开。
3. 分别测试 Wi-Fi、蜂窝网络和飞行模式。在飞行模式下退出后重新启动，核对已导入图文、照片和收藏，再恢复网络测试更新提示。
4. 配置 HTTPS 高德代理后，核对三个地点的标记和实际导航终点，检查系统定位拒绝及未安装高德时的网页路线。
5. 在「备份与恢复」里导出备份并验证可从「文件」选择。重置浏览器或更换站点地址前保留原攻略包和个人备份。只更新攻略时在 iPhone 重新导入，应用代码无需重新发布。
