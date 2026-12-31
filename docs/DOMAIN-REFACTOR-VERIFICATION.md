# 功能域重整验收（2026-12-31）

基线：`1265b5e3b65f73804cddb1b95b621d74ab0bcb97`（AGY 最后提交）。目标重整源码并落实追加的单源、2000 行、分层防逆向门禁；除同功能组件合并和显式运行时端口外，不改变用户功能/视觉，不部署。

| 编号 | 条目 | 方案 | 状态 | 正例 | 反例 | 证据 |
|---|---|---|---|---|---|---|
| D01 | 面板单源 | 按功能域聚合 JS/CSS/HTML；构建清单保序；正常格式化 | 已验收 | 第一轮机械拆分与基线逐字节相同；第二轮格式化、端口注入和单源合并后可重复构建 | 手改产物/新增未登记源被拒绝 | `node tools/build-panel.cjs --check`；最终 475952 B，SHA256 `4560c7c3abea505419a3c97da434c0afd4cf0cef2e7a6c6413677d0f5ea71a33`；格式化前后组合 JS 标准化 AST 一致；manifest 未改 |
| D02 | 后端分域 | 22 个非测试 TS 模块（包含官方与兼容入口）；模型、存储从业务域提为底层；官方 worker 入口不变 | 已验收 | 原业务/权限用例可运行 | 权限、跨Bot、旧版本配置反例仍拒绝 | Node 53/53（原49+2构建+2架构门禁）；官方44/44；`orca plugin types/validate/check` exit 0 |
| D03 | 宠物与粒子 | 实际浏览器操作，用合成数据隔离 | 已验收 | 四种天空；上传默认头像、等你状态回退、重载保持、恢复；1000颗粒子打散复原、标题修改同步 | 页面异常0（真实用户路径的合成场景） | `python tests/pet_particle_browser.py`；独立前后 JSON 字节一致 |
| D04 | 会话/MCP | 保持原入口、权限与操作顺序 | 已验收 | 切页签无白屏、MCP手动/自动/撤权/陈旧拒绝 | 不读真实会话/凭据、不安装 | `smooth_tabs_browser.py`、`bridge_panel_browser.py` 通过；manifest 初始化通过，argv 21369 |
| D05 | 不掩盖历史缺陷 | 以同一组六条原版浏览器脚本对照 | 已验收（结构未新增退化） | 前后两条均通过 | 前后四条均在原断言失败，不报全绿 | 下表 |

## 现存基线失败（本次不修改逻辑）

| 测试 | 基线与重整后一致的失败 |
|---|---|
| `about_browser.py:17` | 静止350ms仍有RAF，头图动画循环未停 |
| `title_particle_browser.py:13` | 头部粒子超过旧180颗上限 |
| `scene_avatar_browser.py:22` | 鼠标悬停后预期 `data-greet=true` 未出现 |
| `drag_reorder_browser.py:41` | 拖拽路径通过，旧Bento装饰断言期望-2px/.28s未匹配 |

D06 分层门禁实测：后端 22 个模块、74 个 import（含类型）；前端 67 个经典脚本源码、308 个实际全局符号依赖；0 逆向。后端无循环；前端同层功能间既有耦合仍存在，不报告独立运行模块。格式化后最大源码 672 行、前端最大约505行；模拟反向 type import、底座/运行时反向全局调用、重复公共 swatch 函数、新增超2000行均被拒。`npm run check:architecture` + `node --test tests/architecture.test.cjs`。

D07 公共色点：两个入口共用 `foundation/color-swatches.js`；原显示顺序、选中色、无色/自动、过期守卫、Esc 等 DOM/焦点/回调共11项前后对照一致。头像、图标、粒子继续复用既有单源。

独立对照：基线和整合候选分别加载同一份合成数据；MCP 面板接入测试使用受控 fixture/本机测试管道。官方 `plugin check` 对纯 HTML 面板提示无可检查组件，因此不能替代浏览器实测。TypeScript strict 有基线既有告警（45→44），不报告全部静态类型通过。未更新真实 Orca、未迁移真实数据。

复现命令见 README；新测试 `tests/panel-build.test.cjs` 包含产物漂移拒绝、未登记源码拒绝、重新生成字节相同。

补充两条历史取色浏览器脚本 `color-entry-browser.py:13`、`palette_browser.py:15` 在基线与最终候选均失败，原因是旧菜单入口已改；实际现行组设置、预设色点、自定义 Hex、图标及重启通过 `group_menu_browser.py`。四个依赖旧源码单行/切片的脚本已改用 AST 命名声明定位；原断言不变，4/4 运行通过，盲测生成器只在 --serve 启用本机合成 fixture 服务。
