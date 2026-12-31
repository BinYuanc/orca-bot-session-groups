# 会话分组 · 现行任务与验收

## 产品目标

用户在 Orca 右侧按 Bot 找会话、归组、调整顺序并打开，不改变原生工作树。首屏保留 Bot、真实状态、主聊天和分组树；搜索和全局状态汇总默认不显示。主聊天始终一行置顶；普通会话可从面板隐藏、可恢复，不删除原生会话。组设置纵排，颜色、图标、组内排序直接操作；解散分组两步确认且保留会话。Bento 按当前任务展示需要关注的会话。不新增无关操作。

主题、天空时段、机器人形象、标题粒子与会话导航分别维护，兼容原配置。机器人使用真实状态 `waiting/busy/sleep/idle`；未知不当做已完成。足以确定同一 Bot 的 running→done 才显示一次短流星。当前宠物和新增形象遵循 [宠物包协议](docs/PET-PACK.md)，图片与代码分离；目光跟随、身体迟缓、点击动作结束还原真实状态，减少动效、隐藏、切 Bot 时清理动画。

## 工程与权限

- 唯一源码与分层规范：[AGENTS.md](AGENTS.md)、[代码地图](docs/CODE-MAP.md)。公共组件行为单源，源码正常格式化后 ≤2000 行，低层不依赖高层，以实际门禁验证。
- 只支持本机 Windows 的 Orca 官方右栏；原生会话/聊天正文、凭据、用户数据、真实会话发送、删除、关闭均不属于本插件操作范围。不访问外部网络或任意文件路径来执行会话整理。
- 主聊天操控的权限、连接、提案和使用方法以 [主聊天操控](主聊天操控.md) 为唯一契约。模型只能使用已接入本机 Bot 的精确会话标识；不能自行开启权限、审批或撤权。不把执行中/未知当成功。

## 交付门禁

| 验收项 | 通过的证据 |
|---|---|
| 生成产物及分层 | `npm run check:generated`、`npm run check:architecture`；拒绝源码漂移、未登记源码、重复公共实现和跨层逆向引用 |
| 核心回归 | `npm test`、`orca plugin test .`、`node mcp/build-manifest.cjs --check` |
| 宠物与粒子 | `python tests/goose_pet_browser.py`，真实选择、重载、还原、清晰单图、有限过渡与身体变化、点击动作、隐藏/降动效停止；`tests/pet_particle_browser.py` |
| 会话与权限 | `tests/smooth_tabs_browser.py`、`tests/group_menu_browser.py`、`tests/bridge_panel_browser.py`；不拿模拟冒充真实 Orca/真实 Bot MCP |
| 真实安装 | 通过 `orca plugin validate/inspect` 及同 ID 原地升级；确认版本、实际产物哈希及配置无损。不卸载重装。Git 版本标签仅用于确证的正式交付 |

现存历史测试待治理：旧版外观/颜色文字入口的 `color-entry-browser.py`、`palette_browser.py`；`about_browser.py` 的旧即刻空闲断言仍失败（独立探针已证实隐藏天空为0持续JS RAF，其他短暂回调另查）；旧标题粒子180阈值 `title_particle_browser.py`；旧 hover greet `scene_avatar_browser.py`；旧 Bento lift `drag_reorder_browser.py`。这些失败须分别定位，不能为了报全绿改变原断言。现行组设置、取色和宠物/MCP 真实浏览器回归已有独立用例。

旧任务卡和验证报告仅通过 Git 历史及正式版本标签追溯，不在当前目录重复维护。
