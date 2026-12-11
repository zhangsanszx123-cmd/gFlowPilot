# FlowPilot 开发规范

## 会话开始与交接

- 每次先读本文件和 `HANDOFF.md`，执行 `git status --short`，核对分支、HEAD、远端及相关差异。以实际代码和验证结果为准，不依赖聊天或模型私有记忆。
- 保留已有未提交改动，不擅自覆盖、撤销或暂存无关内容。不擅自提交、推送或部署；旧交接中的提交授权不自动延续到新任务。
- 重要功能或修复完成时增量更新 `HANDOFF.md`。区分已实现、已验证、待验收和已部署，记录未执行项及失败项；避免无限追加会话历史。
- 规范放本文件，当前进度只以 `HANDOFF.md` 为准。`docs/local-ui-patch.md` 是修复细节和历史验证参考，不是新的任务授权。

## 仓库边界

- 本仓库是独立的 TypeScript / Node.js 本地 Flow 浏览器自动化服务，不是 Next.js 项目。
- `origin` 是用户的 `zhangsanszx123-cmd/gFlowPilot`，`upstream` 是 `Rocco3D/FlowPilot`。拉取上游前检查兼容补丁，禁止无审核覆盖。
- 旁边的 `../video-studio/` 是另一仓库，有自己的规范和交接。当前未接入该程序；修改它之前先读取它的 `AGENTS.md` 和 `HANDOFF.md`。
- 依赖版本以 `package.json` 和锁文件为准，构建产物在忽略的 `dist/`。服务运行编译后的文件，源码修改后须构建并在无活动任务时重启才能生效。

## 生图、生视频与账号

- 不为排查或测试提交新的真实生成；优先 FakeDriver、离线 DOM、现有媒体下载和仅切换参数。真实视频会消耗积分，图片也占用账号额度。
- 超时、丢失响应、HTTP 错误或 `post_submit_failed` 不能证明未提交。不得自动重提生成；先查原任务或 Flow，再按原媒体 ID 恢复下载。
- `/jobs` 创建没有幂等键支持。保持单浏览器串行队列；不得通过自动切换模型、账号或收费渠道隐藏错误。
- `maxCredits` 限额必须保留；`confirm:true` 会覆盖单次和月度限制，未经用户明确授权不得自动设置。网页视频生成需显式勾选积分消耗确认。
- `flowpilot login` 使用独立、持久化的 Chrome profile。账号 Cookie、令牌、私人提示词和媒体不得写入交接或提交到 Git。
- 本地账号使用独立 profile：`login --profile name` 登录，`accounts use name` 显式选择。切换/网页登录须拒绝运行中或排队任务；切换期间拒绝新任务，清空模型/余额/登录缓存并保留任务 profile 归属。旧任务视为 default，不得自动切号重试。此功能不代表多租户权限隔离；真实双账号切换验收状态以交接为准。

## 浏览器兼容

- 主要入口：`src/browser/session.ts`，`src/flow/selectors.ts`，`settings-read.ts`、`settings-apply.ts`、`models.ts`、`download.ts`。
- 模型选择使用共享 `selectModelMenuItem`：聚焦后 Enter，并等待实际名称匹配。普通/强制鼠标点击可能只关闭菜单而未选择；不能跳过最终设置校验。
- 菜单 `Leaving Dec 8` 等退役标签不是模型名，统一经 `parseModelItem` 规范化；旧请求也需兼容，不得混淆真实版本。
- 图片比例菜单与模型菜单均有下拉箭头，必须排除比例按钮。新图片比例读 aria-label，不能仅依赖摘要的通用 crop 图标。
- 固定时长/分辨率可能无可选 chip；已匹配值可跳过点击，改变为不支持值仍需拒绝。
- 诊断附着已有 Chrome 时使用 `chromium.connectOverCDP(url, {noDefaults:true})`；额外默认 CDP 连接会覆盖下载目录，断开后临时目录删除可能导致 saveAs ENOENT。不要与活动任务并行操作页面。
- 参数检查前必须进入项目页并设置有限超时，不能在 Flow 首页上等待项目设置按钮。检查结束恢复适当设置；不触发生成。

## HTTP 与文档

- HTTP 仅监听 loopback，保留 Host 校验。数据、修改和媒体文件接口需 Bearer token；不得暴露任意路径读写或放宽跨域。
- `/ui/session` 仅供网页：要求 Origin 与当前 Host/端口精确匹配，提供的 Sec-Fetch-Site 必须是 same-origin；令牌仅留内存，不进 URL 或浏览器存储。
- JSON 使用 UTF-8 charset，兼容 Windows PowerShell。保留 no-store、nosniff 等响应头，以及网页 CSP。
- `/docs` 为只读、离线 Swagger UI；`/openapi.json` 和 `/llms.txt` 为 AI 入口，不包含用户数据或凭据。现有 API 鉴权不因公开文档而放宽。
- OpenAPI 由 `src/server/openapi.ts` 构建，优先从 Zod 生成契约。变更 API 时同步文档、示例和测试；示例价格不代表当前模型可用性或固定费用。
- `output/`、`temp/`、`dist/`、`node_modules/` 被 Git 忽略；不要提交下载、截图、账号或运行时任务记录。

## 验证

- 常规：`npm run typecheck`、`npm run lint`、`npm test`、`npm run build`、`git diff --check`。
- 离线菜单回归：构建后执行 `node scripts/check-settings-ui.mjs`，需要本机 Chrome。
- 浏览器 UI 测试：PowerShell 设置 `$env:FLOWPILOT_UI_BROWSER_TEST='1'` 后执行 `npx vitest run test/unit/ui-browser.test.ts`；使用隔离浏览器和 FakeDriver，不操作真实账号。
- OpenAPI：`npx vitest run test/unit/openapi.test.ts test/unit/http.test.ts`；校验由 dev 依赖 swagger-parser 完成。
- 本地 headless Chrome 使用 `--no-proxy-server`，避免系统代理拦截 localhost。测试范围及已知失败见交接，不得将旧验证写成本轮全部通过。
- 重启前查活动任务；无活动任务再运行 `flowpilot service stop` / `flowpilot service start`。运行信息不能替代鉴权、登录和最终生成下载验证。
