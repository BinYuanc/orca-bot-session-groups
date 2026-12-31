# 代码地图（按任务找源码）

## 先看这张表

面板源码统一在 `panel/source/domains/`，一个功能域内同时维护 HTML、CSS、JS；后端在 `src/` 下按业务域维护。文件名统一使用小写 kebab-case，使用“对象-职责”命名；同一个行为仅维护一个实现。

| 要做什么 | 找前端域 | 主要文件 | 找后端域 |
|---|---|---|---|
| 换宠物外形/表情/眨眼 | `pet/` | `mini-orb.html`（造型）、`mini-orb-appearance-and-expressions.css`（表情视觉）、`greet-and-blink.css`、`greeting-interaction.js`、`mini-orb-pointer-gaze.js`（目光跟随）、`avatar-selection-and-storage.js`（换图） | `preferences/`、`status/` |
| 关于页文字粒子/标题粒子 | `about/` | `foundation/text-particle-engine.js`（共享粒子引擎）、`panel-title-particles.js`、`editable-about-page.js` | `preferences/` |
| 换天空图、时间、星空/流星 | `sky/` | `pixel-landscape-painter.js`、`banner-animation-and-style-switch.js`、`scene-artwork.css`、`task-completion-meteor.css` | `preferences/`；纯状态判定 `foundation/scene-and-mascot-state.js`（面板） |
| 会话分组/排序/拖拽 | `groups/` | `apply-group-change.js`、`group-settings-menu.js`、`drag-reorder-groups-and-sessions.js`、`session-order-and-fold.js` | `groups/` |
| 会话显示/主聊天/隐藏/批量整理 | `sessions/` | `home-and-session-row.js`、`open-and-select-session.js`、`hidden-sessions-page.js`、`bulk-organize-and-undo.js` | `sessions/`、`groups/` |
| 新会话同步、状态刷新时钟 | `app/` | `live-session-refresh.js`（5/20秒及隐藏暂停）、`session-tree-reconciliation.js`（增量树与锚点）；目录复用 groups.view，状态复用 groups.status | `sessions/`、`status/` |
| 运行状态/等你提醒 | `status/` | `refresh-session-status.js`、`session-status-indicators.js`、`waiting-reminder-actions.js` | `status/` |
| Bento 总览 | `bento/` | `overview-cards.js`、`overview-cards.css` | 复用 `status/`、`shortcuts/` |
| 1–9 编号/快捷键 | `shortcuts/` | `numbered-session-navigation.js`、`jump-request-feedback.js` | `shortcuts/` |
| Bot 页签/全局菜单 | `navigation/` | `bot-tabs.js`、`load-bot-workspace.js`、`panel-header.html`、`panel-overflow-menu.js` | `sessions/` |
| 色板、图标、主题 | `appearance/` | `color-and-icon-picker.js`、`foundation/icon-rendering-and-image-codec.js`、`theme-preference.js` | `preferences/` |
| 设置/导入导出 | `settings/` | `preferences-and-backup-pages.js`、`draft-and-discard-guard.js` | `preferences/`、`configuration/` |
| MCP 权限、预览与确认 | `mcp/` | `authorization-and-proposal-actions.js`、`proposal-review-page.js`、`bridge-state-and-refresh.js` | `mcp-bridge/`、根目录 `mcp/` |
| 面板入口、页面协调 | `app/` | `bind-panel-actions-and-start.js`、`route-pages-and-render-session-tree.js`、`header-scene-and-pet-presentation.js` | `orca-runtime/`、`src/worker.ts` |
| 公共控件、菜单、提示 | `foundation/`、`runtime/` | `foundation/dom-element-factory.js`、`runtime/overflow-menu-coordinator.js`、`runtime/session-tooltip-attachment.js` | `shared/` |

前端与后端域都是项目根目录下的独立树。例如 `panel/source/domains/pet/mini-orb.html`、`src/domain-model/appearance-assets.ts`。

## 会话个性设置与 MCP 管理

- `src/domain-model/group-state-schema.ts`：统一 `chatMeta` 校验与展示投影；`src/groups/session-group-commands.ts`：面板与 MCP 复用的唯一变更逻辑，包括组内置顶边界。
- `panel/source/domains/sessions/session-metadata.js`：各界面统一会话显示名、颜色和置顶读取。原生 `title` 与精确ID始终保留。
- `mcp/stdio.cjs` → `src/mcp-bridge/proposal-transaction-commands.ts`：严格参数白名单、真实ID、同Bot原子提案/确认/撤销，调用共享分组/会话变更逻辑。

## 会话极限渲染与工坊入口

- 长列表挂载：`panel/source/domains/sessions/virtual-session-window.js` + CSS；逻辑列表继续由分组域计算，完整排序仍使用 `groups/drag-reorder-groups-and-sessions.js`。
- 运行流光：`groups/running-session-flow-lines.js` / CSS；设置与预览 `settings/flow-settings-page.js` / CSS，偏好由 worker `preference-schema.ts` 统一校验/保存；状态唯一来源 `status/session-status-indicators.js`。
- 待你接力：`status/waiting-relay.js` / CSS；后端等待事件在 `src/status/session-status-service.ts`。
- 宠物工坊界面：`pet/pet-workshop-page.js`、`pet/pet-workshop-preview.js`；共享播放器 `pet/pet-frame-player.js`，自定义当前包缓存 `pet/pet-custom-store.js`。后端入口 `src/preferences/pet-workshop-commands.ts`、资产持久化 `src/storage/pet-library-store.ts`，唯一包校验 `src/domain-model/pet-pack-schema.ts`。
- 可复现合成压测：`tests/performance/README.md`，保持真实生成面板与 worker 源码，不重复实现业务逻辑。

## 如何换机器人（维护入口）

新增完整动画形象先读 [宠物包协议](PET-PACK.md)：只需增加 `design-assets/pets/<id>/` 数据与图像，通用播放器按契约加载。

只换图片：插件设置 → 机器人形象，默认、忙碌、等你、睡眠四种状态支持独立图片，缺少状态图用默认图。开发新内置宠物：在 `panel/source/domains/pet/` 修改造型、视觉和互动文件；从 `app/header-scene-and-pet-presentation.js` 读取状态传递协议，以 `idle/busy/waiting/sleep` 和 `data-mood` 为现有契约。状态来源、授权和分组不归宠物所有。若修改模板，保持面板引用的 `#pixel-robot`、`#robot-avatar` 和相关可访问性契约，或显式更新所有调用及测试。当前是源码级域隔离，仍是 Orca 的单页 classic script 运行方式；并非第三方 JS 热加载接口。

## 分层和单源：底座不认识下游

| 层级 | 前端目录 | 职责 | 允许依赖 |
|---|---|---|---|
| 0 底座 | `foundation/` | 纯状态算法、DOM 构件、图标/图像、色点、粒子算法 | 平台标准 API、同层基础模块 |
| 1 运行时 | `runtime/` | 面板状态、通用交互守卫、菜单浮层和应用端口 | 底座、同层 |
| 2 功能域 | `pet/`、`about/`、`sky/`、`groups/` 等 | 用户任务行为和页面 | 底座、运行时、现有同层功能接口 |
| 3 应用编排 | `app/` | 组装页面和注册端口回调 | 所有低层 |

前端仍兼容 Orca 的单 classic script，不能把“没有 import”当作没有依赖。`tools/check-architecture.cjs` 通过 Acorn+ESLint Scope 解析组合脚本的实际全局符号引用，拒绝向高层引用。`runtimePorts` 只在应用入口注入 (`closeChoice`、`draw`、`renderDecor`)，下游请求由运行时端口转交，基础模块不直接访问下游实现。同层功能域有既有互相调用，尚不是独立插件/ES Module；不把它们假装成纯底座。

后端：`shared` (0) → `domain-model` (1) → `storage`/`orca-client` (2) → `configuration`、`groups`、`preferences`、`sessions`、`shortcuts`、`status` (3) → `mcp-bridge` (4) → `orca-runtime` (5) → `worker.ts`/兼容入口 (6)。代码 import 只能依赖同域低层或更低层，不允许反向、跨同层域、循环（含类型 import/re-export）。门禁使用 TypeScript AST。

相同任务行为优先走公共入口：预设颜色 `foundation/color-swatches.js`，关于和标题粒子 `foundation/text-particle-engine.js`，图标和头像上传 `foundation/icon-rendering-and-image-codec.js`，菜单 `runtime/overflow-menu-coordinator.js` 与 `runtime/overflow-menu-selection.js`，按钮 `runtime/guarded-button-control.js`，状态标记 `status/session-status-indicators.js`。两处样式差异走参数并共用行为；不能把不同保存策略硬合一。新增公共行为先检查这张地图；门禁核验关键公共函数唯一来源。源码经过正常格式化再检查 2000 行上限，生成物和图片不计。

## 构建与发布边界

- `panel/source/panel-shell.html` 是唯一页面壳；`script-order.json`、`style-order.json` 明确执行/级联顺序。新增文件必须列入对应清单。不要直接改生成后的 `panel/index.html`。
- 原图单源：`design-assets/sky-{sunrise,day,dusk,night}.webp`。构建时嵌入 `sky/scene-artwork.css`，不用手拷贝 base64。`tools/embed-art.py` 是兼容的构建入口。
- `node tools/build-panel.cjs` 生成面板；`node tools/build-panel.cjs --check` 检查生成物、清单、源码覆盖和 JS 语法。构建产物保留在 Git，确保 Orca 插件 manifest/原有浏览器测试入口不变。仅源码写入是一次改动，生成物是可复现结果。
- `src/worker.ts` 是 Orca SDK 注册入口，`src/orca-runtime/create-worker-api.ts` 组合后端域。旧 `src/status.ts`、`src/bridge-server.ts` 是兼容入口，实际逻辑只在域内维护。
- 根 `mcp/` 是 stdio/本机管道/manifest 构建契约；改 MCP 时先理解 `mcp/build-manifest.cjs` 的内嵌机制，执行 `node mcp/build-manifest.cjs --check`，不复制第二份协议、权限或配置状态。
- `npm ci` 安装仅开发/门禁依赖（Acorn、ESLint Scope、TypeScript、Prettier），不会加入插件运行时；`npm run check:architecture` 核查实际源依赖。测试入口见 `tests/`（现有路径保留供自动回归）。测试失败先确认基线与改动，不能篡改预期绕过。交付必须展示真实回归证据。
