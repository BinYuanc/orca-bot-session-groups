# 会话分组 v0.3.7：主聊天操控
## 任务卡
用户要做：在 Orca 主聊天里直接让现有模型整理会话组、恢复或隐藏会话、修改插件外观，不再逐项手点。
第一眼：会话分组树和总览维持原样；顶部插画自然延伸到主聊天下方，工具栏悬停/键盘聚焦出现。
下一步：设置→主聊天操控→开启连接；Orca 的 MCP 工具管理中启用本插件提供的服务器。需要每次审核就保持自主执行关闭；希望模型全自主则明确打开“自主执行”。
默认隐藏：无提案时的待处理列表、令牌/路径/技术协议、头像原始字节、聊天正文。没有假进度或后台推理。
复用 v036 的唯一 worker serialize/root/commit/变更校验、图标及头像总额、现有设置/主题/调用入口；既有公共 CLI 只读 Bot/会话元数据。没有正式外部 worker RPC，因此不使用 dev request 冒充生产接入。
## SDD 和验收计划
|编号|条目|方案|状态|正例|反例|证据|
|---|---|---|---|---|---|---|
|M01|连接|正式 manifest MCP stdio、Windows 本机随机命名管道；专属目录 ACL 禁继承、仅本账号和系统/管理员，随机能力令牌、本机租约|已验收（隔离）|打开面板开启后真实 JSON-RPC 能读元数据|未配对、离线/过期、伪管道或旧令牌拒绝|tests/mcp-stdio.test.cjs、tests/bridge-server.test.ts|
|M02|范围|所有已接入本机 Bot 统一授权；Orca 的配置仍决定哪个 Bot 得到工具。操作每个提案必须指定精确 Bot ID，只能操作其真实普通会话及插件全局外观|已验收（隔离）|A组变更不影响B；可明确另建B提案|远程/未知/歧义Bot、错Bot ID、主聊天、已关闭会话拒绝|tests/bridge-worker.test.ts|
|M03|审批|默认自主关闭，MCP 只能读/提案/状态/取消；物理面板确认绑定摘要后唯一事务写；启用自主才自动同一事务|已验收（隔离）|真实提案pending→面板批准→applied；auto一次写|MCP无审批/开权限工具、非法操作、假摘要不得写|tests/bridge-server.test.ts, tests/bridge_panel_browser.py|
|M04|撤权|切换连接/自主立即失效 generation；提交前同步复核授权、时限和根 revision；重启需重新开启、面板不在线不提供工具、不补发旧请求|已验收（隔离）|正常新提案一次应用|CLI查询卡住后关闭auto→释放→0新增写；旧token拒绝|tests/bridge-server.test.ts|
|M05|提案|最多50步，明细上限100行/12KB，单提案一次根写；严格白名单、幂等 ID、有期限；真实失败/冲突不报成功；撤销仅最近已应用且同根revision/current授权|已验收（隔离）|创建新组+移动+隐藏+外观一次commit；旧根撤销成功|无效操作/重复ID异内容/预览变更/过期/并发变更/头像超预算零提交|tests/bridge-worker.test.ts, tests/bridge-server.test.ts|
|M06|图片|沿用既有安全64px PNG解码校验和256KiB总配额（源 PNG/JPEG/WebP可由用户面板选文件重编码；MCP只可送已重编码64x64 PNG data URI，或空串恢复）|已验收（隔离）|自定义形象与旧头像数据保留|SVG、URL、任意磁盘路径、伪图、过量拒绝|tests/bridge-worker.test.ts|
|M07|界面|全范围两个开关、待确认提案按需、状态和撤销可见；hero背景到主聊天分隔线、工具悬停/按键聚焦/触摸可用|已验收（隔离）|320/440无溢出、切换不闪、旧功能可用|不可将待处理显示为已完成、不在首屏恢复搜索或状态汇总|tests/bridge_panel_browser.py 和 evidence|
|M08|真实 host|官方 validate/check/test；候选尚未装、真实 Bot MCP 接入/首次调用须用户批准后验证|阻塞（待安装批准）|Orca安装后新 MCP出现在 From plugins 且Bot实际调用成功|不能以 dev request/模拟替代真实 agent调用|orca plugin validate/check/test; 待原生验证|
## 未交付边界
不能证明调用者来自 Home Chat 或独占身份。已接入此工具的本机 Bot、包括其普通会话，拥有相同范围；同 Windows 用户的任意本地进程不属于强身份安全边界。MCP 不读取聊天正文/凭据、不操作真实聊天删除、关闭、发送消息、不读任意路径、不联网、不增加模型API Key。候选不安装、不授权真实 Bot。主聊天操控开关只在当前 worker 会话生效；用户关闭/撤销、面板离线、worker重启时旧提案与连接令牌失效。停机不补发未知结果。
