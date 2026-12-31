# 新增宠物形象（Orca 自有数据包）

## 用户如何操作

会话分组插件 → 设置 → 机器人形象 → 选择「橙围巾小白鹅」。保留「经典机器人 / 自定义图片」入口；以前的四张状态图不删除。白鹅支持九方向清晰目光与短时过渡、轻微身躯惯性跟随、真实状态表情以及点击轮播六个动作。动作不改变会话的真实状态，结束回到当前真实状态。用户减少动效或页面不活动时停止动画。

## 运行时宠物工坊

设置 → 机器人形象 → 宠物工坊，导入单个 `.orcapet.json`（透明静态 PNG/WebP、内嵌 data URI），浏览器逐帧真实解码后预览四状态与点击动作，确认保存后再选择使用。无需修改源码或重新安装插件。已选宠物不可直接删除，先换其他形象；导出使用同一数据格式。旧版图片设置仍可用；内置包无需读取自定义资产。

运行时 JSON 采用与内置 `pet.json` 相同的 `schemaVersion:1`、`id`、`displayName`、`preview`、`frames`、`gaze`、`animations`、`clickActions` 字段；只把 `frames` 里的文件名替换为 `data:image/webp;base64,...` 或 `data:image/png;base64,...`，其他帧引用保持不变。导入 ID 自动规范化为 `custom-...`。单帧 ≤150 KiB，宽高 ≤512px，最多96帧。

工坊上限：3 个自定义包，每包图片压缩后 ≤512 KiB，总计 ≤1.5 MiB；所有包不执行代码、不加载外部 URL、不能引用本地路径。存储与日常分组配置独立，应用只加载当前一包；列表只取元数据和预览。CLI/主聊天 MCP 不开放运行时导入权限。Orca SDK 未公开 own-storage 宿主容量上限，接近满载行为须在真实宿主另测。

## 以后让 AI 增加形象

1. 只新增 `design-assets/pets/<小写-kebab-case-id>/`。其中 `pet.json` 声明形象名、预览、姿势、9 个目光方向、真实状态动画和点击动画；图片为相同尺寸、透明、静态的 PNG 或 WebP。可直接参考 `design-assets/pets/white-goose/pet.json`。
2. 每个图像 ID 对应一个局部文件名，不需要额外 JS 或 CSS。动画可登记一帧或多帧，`frameMs` 表示每帧持续时间，`loop` 表示是否循环；点击动画必须有限时并自动返回真实状态。允许每个动作复用同一份图像，禁止复制播放器。
3. `node tools/build-panel.cjs` 自动扫描这些数据包，生成 Orca 单页 HTML 的素材注册表和后端可选 ID 列表。禁止手改生成物 `panel/index.html`、`src/domain-model/pet-pack-registry.generated.ts`。
4. 运行 `npm run check:generated`、`npm run check:architecture`、`npm test` 和真实浏览器宠物回归，验完后按官方同 ID 升级流程更新插件。

无需修改现有会话、分组、MCP 权限或播放器，也不需要把图集放入头像/配置存储。当前版本的新增方式是向 Git 源码添加数据包再构建；**尚未开放运行时导入 ZIP、自定义脚本或任意目录**。普通图片仍可从原设置界面上传。

## 数据契约

- `schemaVersion` 为 1；`id` 必须与目录名一致且不能占用 `classic`。
- `frames`：图像 ID → 仅本目录内透明图片文件名；同包统一分辨率，最大 512×512、单帧 ≤150 KiB、总素材 ≤1 MiB，最多 96 帧；内置素材库合计 ≤3 MiB（避免面板首屏变重）。白鹅 320×320、16 帧约 292 KiB。
- `gaze`：`center/up/upRight/right/downRight/down/downLeft/left/upLeft`，各引用 `frames` 中的有效 ID。
- `animations`：必须含 `idle/busy/waiting/sleep` 四种真实状态；可加其他动作。每个值为 `{frames:[图像ID...],frameMs:整数80~5000,loop:布尔}`。
- `clickActions`：有序动作列表，不得引用真实状态名；非循环，且每次最长 15 秒。
- `preview`：图像 ID。`displayName` 供设置页显示。
- 只接收经过共享校验器校验的数据和静态透明图片；不接受 URL、绝对/上级路径、JS、SVG、任意外部执行。`selectedPetId` 仅是插件现有配置中的小字符串，旧备份不含字段时保留已有选择，未知 ID 被拒绝；合法 ID 由内置数据包登记和自定义宠物库分别提供；选中与播放共用同一调度器。

## 与 Codex 桌宠的关系

参考 [Codex 官方宠物素材契约](https://github.com/openai/skills/blob/main/skills/.curated/hatch-pet/references/codex-pet-contract.md)：外观资源与播放器分离、固定网格/动作数据、同一套状态调度。这里使用独立透明帧 + 9方向契约，针对 Orca 窄侧栏，不直接引入 Codex 运行时，也不宣称兼容 Codex 的原始素材包导入。

## 性能与验收

首屏只使用所选形象，动作/凝视按需要切换；目光由同一个 pointer spring 驱动，方向带滞回，稳定只显示一张预解码原图，换向旧图最多84ms低透明度淡出、快速切换不累积重影。身体活动时只有同一弹簧驱动，结束后平滑回位。天空灯塔由CSS透明度控制，可见才播放，无持续JS绘制。不启动第二套持续全局动画。隐藏、切换、减少动效时停帧；图像保持相同尺寸和锚点，透明边缘，避免抖动。测试检查方向图变化、点击动作、到期回实况、选包持久化和恢复旧图；添加第二个模拟包只增数据可被注册，未知路径拒绝。白鹅为多视角 2D 帧 + 小幅透视/惯性位移，不是可任意实时旋转的 3D 模型。

渲染验收口径：同条件 Chromium fixture 移动测试，原持续整图混合325次 pet drawImage 降为0；新方案最多短暂2图（原84ms淡出），稳定指针23个采样均为单张原图；60Hz帧间隔 P95 16.8ms、无>25ms帧（实际 Orca/其他机器需实测）。天空在可见主界面仅CSS灯塔动画，静止、设置、隐藏均0持续JS画布RAF，降低重复动画和视觉重影。
