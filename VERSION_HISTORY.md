# 版本记录

源码唯一真源为本仓库 `main`。已交付版本以 Git 轻量标签 `vX.Y.Z` 为准；旧任务卡、旧报告及当时源码由对应 tag/commit 追溯，不保留多份现行文档。

- 查看真实版本：`git tag --list "v*"`。
- 查看指定版本内容：`git show v0.3.8:README.md` 或 `git log --oneline --graph`。
- 发布步骤：源码验收、合并、正常推送，官方同 ID 安装、核验版本和数据保持，再打正式 tag。未安装候选不打发布标签。
