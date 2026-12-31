# Orca 会话分组插件 · AI 开发入口

- 先按用户要完成的任务读 [docs/CODE-MAP.md](docs/CODE-MAP.md)，进入相关域，不通读或修改无关功能。修改前说明任务、关键交互、复用的实现、影响范围。
- 前端源码在 `panel/source/domains/<domain>/`，同一域聚集 JS/CSS/HTML；后端源码按域在 `src/`。文件使用小写 kebab-case 和明确的对象-职责名称，同一行为唯一公共实现。源码按正常格式化后的行数建议不超过 2000 行，本项目门禁强制上限，超限按职责拆分，不压成超长行。现有文件有实现则复用，页面差异通过参数或组合处理。
- 分层只允许下游依赖底座：前端 `foundation → runtime → 功能域 → app`，后端 `shared → domain-model → storage/orca-client → 业务域 → mcp-bridge → orca-runtime → 官方入口`。箭头是构建/提供方向，代码引用只能反向走向左侧或允许的同层域，禁止向高层引用；应用通过显式端口注入回调。`npm run check:architecture` 必须通过。前端现有同层功能域共享 classic-script 状态，不能伪称已完全模块化；新增功能优先用稳定公共接口。
- `panel/index.html` 是生成物。编辑域源码、更新顺序清单，执行 `node tools/build-panel.cjs`，再执行 `node tools/build-panel.cjs --check`；检查必须通过，保证所有已创建域源码确实进入构建。保持 JS 执行/CSS 级联顺序，禁止绕过构建直接编辑产物。
- 更换宠物先进入 `pet/`，不改分组、会话和权限逻辑。设置保持单源；新状态或数据不要靠标题猜测。不要改变现有用户配置、权限或会话数据来通过测试。
- 核心验收命令见 README；实际改动对应的浏览器功能回归必须跑，不能用静态检查替代。基线先失败的测试单列，不能宣布全绿。安装、发布和 GitHub 同步与源码修改分开处理。
