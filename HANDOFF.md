# 当前交接（2026-12-11）

## Windows 双击启动

- 根目录新增 `flow.bat`，自动进入脚本所在目录，检查 Node.js >=22.12 与 npm。缺少构建依赖或 Swagger 资源时执行 `npm ci`，随后 build、service start，并按实际配置端口打开工作台。已有服务复用，启动失败保留窗口显示错误。
- 已从项目外目录实际执行成功，服务继续复用同一 PID，浏览器打开命令成功，健康检查 ok。模拟缺少 Node.js 时返回 1 并显示安装提示。构建与 diff 检查通过。本次按用户要求提交启动脚本与交接更新。

## Cookie 管理页更新

- 本地 Cookie 迁移真实验证（用户询问本地能否实现后执行）：活动任务 0，原 profile 的 doctor 返回 signedIn=true。以 noDefaults 只读附着原 Chrome，将完整 Google cookies 在内存中经现有 parseCookies 校验后导入全新临时 Chrome profile。第一次额外使用 no-proxy-server 导致页面超时，去除此测试参数、使用系统默认代理重试后页面正常加载，但停在 `flow.google.com/about`、signedIn=false、项目链接 0、无网络错误。本轮完整 Cookie 迁移到本机独立 profile 亦未通过真实登录验收。未导入 Local Storage/IndexedDB，未提交生成，未修改原登录 Cookie，临时 profile 已关闭删除，真实 Cookie 值未输出或写入仓库文件。

- 最新截图模型读取失败排查时，活动任务 0，CDP 只读确认 Flow 停在 `/about` 且显示 Sign in。源码补充默认项目入口的未登录错误（HTTP 409 login_required），以及首页已跳转项目时直接复用项目。typecheck、lint、build 通过，HTTP/账号测试 46/46（后续项目路径判断仅构建/typecheck/lint 验证）。首次真实模型重查在旧代码位置保护下超时。
- 用户确认专用 Chrome 登录完成后，重新确认活动任务 0，已 stop/start 加载最终修正。真实 doctor 返回 signedIn=true、connected=true，`/models` HTTP 200 返回 3 个图片模型（Nano Banana 2 Lite、2.1、3）和 2 个视频模型（Omni 1.2 Flash、Veo 3.1 - Lite）。隔离 headless 浏览器访问真实工作台确认模型、比例下拉正常，图片提交按钮可用，切换视频显示对应模型，页面 JS 错误 0。仅读取/切换设置，未提交生成。模型读取已恢复；此结果来自手动浏览器登录，不代表 Cookie 导入真实登录验收通过。

- 按最新要求将免插件方法置于输入框下教程首位，说明 Chrome/Edge F12 → Network → 刷新 Flow → Headers → Request Headers → Cookie 完整值，直接粘贴导入。附 Chrome 官方说明及会话 Cookie 有效期说明，扩展 JSON 导出步骤保留在折叠区。typecheck、lint、build、diff 检查通过，Admin UI 用例正文通过但首次浏览器清理 hook 10s 超时；以命令行 hookTimeout=20000 复跑 1/1 通过。已检查手机截图，重启前活动任务 0，重启成功并核对在线教程与健康检查。

- 管理页输入框下已补充五步 Cookie JSON 获取教程，包括 Cookie-Editor 官网安装入口、在已登录 Flow 标签页导出 JSON、下载文件打开复制、粘贴导入与刷新模型步骤，以及可展开格式示例。typecheck、lint、build、diff 检查通过，针对 Admin 的隔离浏览器测试 1/1，通过手机截图检查。重启前活动任务 0，服务已重启并确认在线页面包含教程。

- 用户最新要求为新增 `/admin` 输入 Cookie 并刷新，不需要工作台账号切换。已将工作台切换表单替换为管理页链接，保留原 CLI/API 兼容性。
- 已实现 `/admin`、`POST /auth/cookies`。支持 Cookie header 文本、JSON 数组和 storageState cookies，校验 Google 域及有效期。相应域 Cookie 替换失败时恢复原值，成功后刷新 Flow。模型、余额及登录缓存清空，活动/排队任务和并发切换阻止导入，保留 Bearer 与同源会话鉴权。
- 管理页成功后清空输入框，并调用 doctor 检查登录。Cookie 不写日志、交接或响应。持久 Cookie 由 Chrome 保存，会话 Cookie 生命周期遵循 Chrome。尚未使用用户真实 Cookie 验收。
- 本轮 typecheck、lint、build、diff 检查、离线设置回归通过。相关测试最初 54/54，补充活动任务拒绝断言后 Cookie/HTTP/OpenAPI 41/41。隔离 Chrome UI 7/7，通过手机截图检查；另在隔离 Chrome 验证导入、域替换、刷新和持久 Cookie 重启保留。完整测试 255 通过、7 跳过、1 失败，仍为既有 service idle timeout 用例。
- 重启前确认活动任务 0，本地 stop/start 成功，健康检查 ok，`/admin` HTTP 200。未提交、推送或部署远端。

## 当前目标

- 用户确认 Ubuntu 上由自己使用一个账号，要求本地登录后将登录态导入服务器，并明确授权将当前改动提交 Git、推送 origin/main。
- 本地手动 Chrome 登录与模型读取已验证。Cookie 写入入口及教程已实现，真实 Cookie 导入曾返回 CookieMismatch，跨机器登录仍未通过验收。尚未提供服务器连接信息，Ubuntu 部署配置和服务器实测待完成。独立项目尚未接入 `../video-studio/`。

## 本次提交验证

- 本次提交前重新执行 typecheck、lint、build 均通过。完整测试 255 通过、7 跳过、1 失败，失败仍为 `test/unit/service.test.ts` 的 `is reset by requests other than /health` 5000ms 超时。保留该已知失败状态。
- 已 fetch origin，提交前 HEAD 与 origin/main 同为 657273c，无分叉。待提交文件为源码、测试、文档及依赖锁文件，不含下载媒体、Chrome profile 或真实登录凭据。

## Git 与工作区

- 分支 `main`；本次提交基于 `657273c`（本地图片网页、模型切换和退役提示修复），之前补丁为 `febd3bd`；原上游基线 `e0dce06`。本次提交包含下述工作区功能和交接，最终提交号以 Git 为准。
- `origin`: https://github.com/zhangsanszx123-cmd/gFlowPilot ；`upstream`: https://github.com/Rocco3D/FlowPilot 。
- 本次提交范围包括视频网页、固定视频参数、Swagger/OpenAPI/AI 文档、账号基础兼容、Cookie 管理页与教程、登录检测、依赖锁文件、测试、开发规范及交接。
- 工作台已移除账号切换入口，原 CLI/API 保留兼容。未修改 video-studio。已构建并重启本地服务，Ubuntu 服务器部署尚未执行。

## 已实现

- CLI 已安装链接，可从任意目录调用 `flowpilot`。源码在本目录，TypeScript 构建到 `dist/`，Node 启动本地 HTTP 服务。
- `/ui` 图片/视频切换：真实模型列表、比例、数量、视频时长/分辨率、预估积分、下载画质、项目参数、任务列表、轮询、图片/视频预览和下载，以及现有媒体恢复下载。
- 视频默认积分上限 20，图片为 0；视频需勾选费用确认，未传覆盖限额的 `confirm`。提交结果不明时暂停再次提交。
- `/docs` 本地只读 Swagger UI，20 个操作、18 个路径；`/openapi.json` 为 OpenAPI 3.1，`/llms.txt` 提供 AI 的鉴权/轮询/额度/恢复规则。工作台有 API 文档入口。
- schema 从现有 Zod 契约生成，动态使用实际端口；排除内部请求字段和本地输出目录默认值。运行依赖增加 swagger-ui-dist，开发校验依赖 swagger-parser。
- 兼容修复：模型按钮排除比例菜单、键盘 Enter 选择并核验、退役标签规范化、比例菜单、固定视频参数已匹配时跳过无效点击、UTF-8 JSON。
- 已恢复过一个用户生成成功但下载失败的图片：仅下载原媒体，未重新生成。旧失败任务保留，新恢复任务成功。

## 本轮多账号实现与验证

- `GET /accounts`、`POST /accounts/switch`、`POST /accounts/login` 均要求现有 Bearer 鉴权；请求 `{ "profile": "work" }`。账号名限制为安全的 ASCII 标签，拒绝路径穿越；独立 Chrome profile 保留登录态。
- 用户配置目录 `account.json` 只记录 active 标签；切换关闭旧 Chrome，清空模型、余额、登录缓存。新任务顶层 `profile` 写入持久化记录，执行时核对归属；不会自动切号或重提生成。
- CLI `accounts list` / `accounts use <name>`；网页添加账号选择和登录入口，切换后清空项目、媒体 ID 和视频费用勾选，历史任务显示所属账号。
- 本轮相关单测 52/52；显式启用的隔离 Chrome/FakeDriver 浏览器测试 7/7（含切换和 390px 无横向溢出），已查看 `temp/accounts-mobile.png`。typecheck、lint、build、离线菜单回归和 diff 检查通过。
- 本轮全套（不启用浏览器）245 通过、7 跳过、1 失败；唯一失败仍为既有 service idle timeout 用例。随后增加的两项账号单测在相关测试 52/52 中通过，未再重跑全套。早期新浏览器测试因未展开 details 字段而超时，修正测试后 7/7 通过。
- 重启前检查活动任务为 0；本地服务 stop/start 成功；真实 CLI `accounts list --json` 返回 active=default，当前仅 default 已存在。未打开新的真实登录窗口、未改变真实当前账号、未提交真实生成；双账号真实切换和登录仍待用户验收。

## 本机运行入口

- 启动：`flowpilot service start`；状态：`flowpilot service status`；停止：`flowpilot service stop`。
- 网页 http://127.0.0.1:47820/ui ；文档 http://127.0.0.1:47820/docs ；机器契约 http://127.0.0.1:47820/openapi.json ；AI 指引 http://127.0.0.1:47820/llms.txt 。
- 首次/过期登录：`flowpilot login`，完成后关闭该 Chrome 窗口，再 `flowpilot doctor`，确认 Signed in: yes。平时复用 default profile，不必每次登录。
- 配置、令牌和 Chrome profile 按 `src/core/paths.ts` 存在用户目录，不在仓库。不要在交接或聊天中输出实际令牌/Cookie。
- 最后一次已构建并重启成功，健康检查通过；新会话仍须重新检查实际进程、端口和 Git 状态。

## 已验证

- 最新文档阶段：typecheck、ESLint、build、diff 检查通过；OpenAPI/HTTP 30/30，显式启用的 Chrome 浏览器测试 6/6。
- 真实文档页已检查：Swagger 展示 17 操作，无 JS 错误/Execute 控件；不执行生成。截图在忽略的 `temp/api-docs.png`。
- 视频阶段（此前）：HTTP/浏览器 33/33；模拟视频任务校验参数、费用确认、视频元素和 MP4 下载链接。假数据不代表真实视频 codec 已验证。
- 真实设置检查：Veo 3.1 Lite 能设置 720p、8 秒、16:9、x1，读取报价 10 积分；检查后恢复图片模式。只切换设置，没有真实视频生成。
- 图片阶段（历史）：真实菜单曾验证 Lite -> Pro -> 2.1 -> Pro；图片生成由用户自行执行，已有图片成功显示/下载。测试期间没有主动新建真实生成。
- 真实 UI 桌面与 390px 宽度检查通过，截图在忽略的 `temp/`。本地媒体/截图不能随 Git 跨机器恢复。

## 已知限制 / 未执行

- 完整测试套件上阶段为 224/225：`test/unit/service.test.ts` 的 `is reset by requests other than /health` 在 5000ms 超时，串行复跑也失败。未调查原因；最近只执行上述相关测试，不能宣称全套通过。
- 真实视频生成、完整视频下载/播放未验收，不能为了补验擅自调用消耗积分的生成。
- `/models` 缓存一小时；视频能力发现可能只暴露当前时长/分辨率，特别是新 Omni 控件。不支持的参数保持提交前拒绝。
- 保留单浏览器串行队列；支持本地 profile 切换，不提供多租户权限隔离。历史任务与本机下载共用，积分限额仍为全局。
- `flowpilot login --profile name` 登录指定 profile；关闭登录窗口后 `flowpilot accounts use name` 显式切换，再 `flowpilot doctor` 检查。未指定 profile 时登录当前选择；停止服务关闭当前账号 Chrome。网页也支持账号登录/切换；登录不自动选择。
- 已新增 Google Cookie 导入管理页，Google 要求额外验证时仍需人工处理。Google token 导入尚未实现。
- 服务器无桌面部署尚未实现。已讨论 Xvfb + VNC/noVNC，通过远程 Chrome 首次登录并持久化相同系统用户的 profile；推荐 SSH 隧道访问，不能声称已部署可用。

## 后续入口

1. 保留全部未提交改动；请用户用两个真实账号验收：分别登录、关闭窗口、切换、doctor 检查与服务重启后的选择保留。不能为了验收擅自提交真实生成。
2. 已实现账号选择持久化、后台 session 切换、缓存清空、新任务 profile 归属和错号执行拒绝。切换/网页登录在有活动或排队任务时返回 409；切换中拒绝新生成/下载任务。旧任务按 default 处理。
3. 服务器若获授权：新增部署配置，验证 DISPLAY、持久化、同用户登录/服务、noVNC 通道及重启恢复；不得把仅隐藏窗口当无头部署支持。
4. 只在用户明确要求时提交/推送本批变更；更新上游时保留这些兼容修复。

## 相关路径

- `src/server/ui.ts`：HTML/CSS/浏览器脚本，图片视频共用；`http.ts`：鉴权/路由/资源；`openapi.ts`：规范、AI 指引、Swagger 初始化。
- `src/browser/session.ts`、`src/core/paths.ts`、`src/cli/commands/login.ts`、`src/cli/service-control.ts`、`src/flow/real-driver.ts`：登录、profile 和单队列生命周期。
- `src/flow/{selectors,settings-read,settings-apply,models,download}.ts`：Flow UI 适配和下载。
- `test/unit/{http,openapi,ui-browser,flow-settings-read,flow-model-replacement}.test.ts`、`scripts/check-settings-ui.mjs`：主要回归入口。
- `README.md`、`docs/api.md`：启动与 API；`docs/local-ui-patch.md`：补丁细节/历史记录。当前交接以本文件为准。
