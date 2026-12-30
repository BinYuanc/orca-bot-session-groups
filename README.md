# Orca 会话分组 · Windows 本地版 0.1.0

在右侧打开「会话分组」，选择 Bot。用「＋ 新建分组」，拖会话到分组；不方便拖动时点会话右边的「⋯」选择目的组。点击组名折叠，点击会话标题打开 Orca 原会话。移除分组只会把会话送回「未分组」，不会关闭或改名。手动刷新可获取新会话；不展示已关闭会话，不自动打开主会话，切 Bot 时各自的分组互不影响。

## 安装与撤销
适配作者实测的 Windows、官方默认用户安装位置和 Orca 1.4.327。解压后在本目录使用 PowerShell：
```powershell
orca plugin inspect .
orca plugin install .
```
第二条会提示批准所需权限，未批准时不会安装。**自己确认来源和权限后**，运行 Orca 当场给出的、含本次指纹的完整批准命令；不要套用他人指纹。然后：
```powershell
orca plugin open local.bot-session-groups
```
若提示插件系统未启用，先在 Orca 的 Settings → Plugins 决定是否开启；无工作区时先回到已打开的工作区。禁用：`orca plugin disable local.bot-session-groups`；卸载：`orca plugin uninstall local.bot-session-groups`（会删除插件保存的分组，不删除 Orca 原会话）。不建议常驻使用 dev load：它会监听源码变动。

## 权限与数据
此插件需 **trusted-worker（当前 Windows 用户权限）**，不是只读沙箱；原因是 Orca 没有公开的 Bot 专属列表/打开 API，需在本机调用官方 Orca CLI。manifest 声明的附加能力只有 storage:own。源码不访问网络、不直接读写 Orca 会话库、不操作 Git/终端、不自动发送消息。只调用本机官方安装目录下的 orca.exe，使用独立参数数组，强制 local、不经 shell。列表接口返回的对话摘录不写日志、不进面板、不落盘；面板只接收 Bot 标识和名字，以及会话 ID、标题和 Home 标记。分组只在插件自己的存储内保存（按 Bot ID 隔离），打开命令始终传所选 Bot、原会话 ID 和 --focus。仅支持当前 Windows 默认用户安装路径，不支持远程/WSL；网络插件或第三方市场均不需要。并发修改不静默覆盖，冲突需刷新。

## 验证与证据
```powershell
orca plugin validate .
orca plugin check .
orca plugin test .
node tests/read_only_probe.mjs
# 已安装 Python Playwright 和 Chrome 时
py -3.12 tests/browser_task.py
```
read_only_probe 只读本地列表，输出数量/字段，不打开会话。浏览器回放使用实际 panel/index.html 和 worker 分组代码，CLI/存储为合成替身，不依赖真实 Orca。Chrome 回放与静态 validate/check 不能替代安装后的真实面板验收。未批准加载、未试真实会话跳转、未验证真实 Orca 宿主重启持久性。真实跳转、实际宿主权限和存储重启行为请在获准安装后再测。示例图：evidence/right-panel-fixture.png。
