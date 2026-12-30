# Orca 会话分组 · 0.3.7
本机 Windows 插件源码的唯一 Git 维护仓库。历史见 [VERSION_HISTORY.md](VERSION_HISTORY.md)；旧候选目录与历史原始证据只供追溯，不继续开发、不复制目录发新版本。

## 现行功能
按 Bot 分组、排序、隐藏/恢复、编号跳转、等你提醒、Bento 总览、时间场景/可换机器人、主题及本机 MCP 主聊天操控。只管理插件自身配置，不发送/删除/关闭原生会话，不读聊天正文。MCP 默认关闭，自主执行默认关闭；详情见 [主聊天操控.md](主聊天操控.md)。本机 Orca 1.4.327 + Node.js 24 对应验收环境，现行 Microsoft Windows；MCP manifest 中记录标准 Node 安装位置，跨电脑部署前按实际 Node 可执行文件路径核对，不含运行时令牌。

## 源码与验证
- panel/：HTML 面板及状态逻辑；src/：worker 和测试。
- design-assets/：原创本地 WebP 插画，python tools/embed-art.py 由原图刷新内嵌资源。
- mcp/：唯一 MCP stdio 源，node mcp/build-manifest.cjs 从两份 MCP 源生成 manifest 中的静态执行参数；必须再跑 node mcp/build-manifest.cjs --check。
- tests/：隔离合成数据的回归入口。Python 浏览器测试需本机 Chrome 和 Playwright。运行会生成忽略的 evidence 目录。
- .orca 为官方生成 SDK 类型，不入 Git；运行 orca plugin types . 可再生成。无项目 node_modules 或私有依赖。

    orca plugin types .
    orca plugin validate .
    orca plugin check .
    orca plugin test .
    node --test tests/mcp-stdio.test.cjs
    node mcp/build-manifest.cjs --check
    python tests/bridge_panel_browser.py

## 版本维护
后续统一在本仓库 main 或短期 feature 分支开发，独立验收后提交；版本号只在准备发布时提高。实际安装经用户同意，使用 Orca 官方同ID原地升级；禁止卸载重装来更新，避免丢分组。已交付版本打轻量 tag（如 v0.3.7）。Git 恢复代码不代表回滚实际存储，不能擅自覆盖用户配置。原始运行证据/截图/备份/聊天及私有数据不入仓库。

首次或更新安装须使用 orca plugin inspect .、orca plugin install . 返回的实际权限及当场批准指纹；不得套旧指纹。当前实际已安装 v0.3.7，canonical repo 源码复用其代码，但移除了生成缓存、运行证据及临时补丁，包 contentHash 会变化，不等同已安装包；不得未授权重复安装。
