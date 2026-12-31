# Orca 会话分组
本机 Windows 插件源码的唯一 Git 维护仓库。历史见 [VERSION_HISTORY.md](VERSION_HISTORY.md)；旧候选目录与历史原始证据只供追溯，不继续开发、不复制目录发新版本。

## 现行功能
按 Bot 分组、排序、隐藏/恢复、编号跳转、等你提醒、Bento 总览、待你接力、宠物工坊（运行时导入/导出）、时间场景/可换机器人、主题及本机 MCP 主聊天操控。只管理插件自身配置，不发送/删除/关闭原生会话，不读聊天正文。MCP 默认关闭，自主执行默认关闭；详情见 [主聊天操控.md](主聊天操控.md)。本机 Orca 1.4.327 + Node.js 24 对应验收环境，现行 Microsoft Windows；MCP manifest 中记录标准 Node 安装位置，跨电脑部署前按实际 Node 可执行文件路径核对，不含运行时令牌。

## 源码与验证

**AI/开发者先读 [现行任务与验收](TASK.md) 及 [代码地图](docs/CODE-MAP.md)**；添加新宠物见 [宠物包协议](docs/PET-PACK.md)，按功能域直接定位。开发约束见 [AGENTS.md](AGENTS.md)。

- `panel/source/domains/`：按任务聚合 HTML、CSS、JS。宠物在 `pet/`、粒子在 `about/`、天空在 `sky/`；其他功能各归其域。
- `panel/index.html`：生成的 Orca 运行入口，禁止手改。`node tools/build-panel.cjs` 构建，`node tools/build-panel.cjs --check` 检查源码/产物一致和覆盖率。
- `src/`：后端按业务域拆分，`src/worker.ts` 只负责官方 SDK 注册。
- `design-assets/`：原创本地 WebP 插画，构建时自动嵌入；`python tools/embed-art.py` 是兼容入口。
- `mcp/`：唯一 MCP stdio/transport 源，`node mcp/build-manifest.cjs` 生成 manifest 内嵌静态执行参数；必须再跑 `node mcp/build-manifest.cjs --check`。
- `tests/`：合成数据回归入口，保留历史测试路径；Python 浏览器测试需本机 Chrome 和 Playwright，运行前创建被忽略的 evidence 目录。
- `.orca` 为官方生成 SDK 类型，不入 Git；运行 `orca plugin types .` 可再生成。需 Node.js 24；`npm ci` 安装仅开发/门禁依赖，无新增运行时依赖。

```powershell
npm ci
npm run check:generated
npm run check:architecture
npm test
node mcp/build-manifest.cjs --check
orca plugin types .
orca plugin validate .
orca plugin check .
python tests/bridge_panel_browser.py
python tests/pet_particle_browser.py
```

## 版本维护
后续统一在本仓库 main 或短期 feature 分支开发，独立验收后提交；版本号只在准备发布时提高。实际安装经用户同意，使用 Orca 官方同ID原地升级；禁止卸载重装来更新，避免丢分组。已交付版本打轻量 tag（如 v0.3.7）。Git 恢复代码不代表回滚实际存储，不能擅自覆盖用户配置。原始运行证据/截图/备份/聊天及私有数据不入仓库。

首次或更新安装须使用 orca plugin inspect .、orca plugin install . 返回的实际权限及当场批准指纹；不得套旧指纹。实际安装版本以 Orca 官方回执和 Git 发布标签为准；从已验收提交生成干净安装产物，避免打入开发依赖和证据。不得未授权重复安装。
