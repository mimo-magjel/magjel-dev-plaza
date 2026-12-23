# projects/

这个目录保存公告板的条目：**一个 GitHub 仓库对应一个 JSON 文件**，例如 `alice--tiny-notes.json`。

- 条目由投稿流程（`scripts/accept-issue.mjs`）自动创建和更新，日常投稿不需要手动编辑。
- 文件名由仓库名生成：小写，把 `/` 换成 `--`。
- 这里只放公开的展示信息（名称、简介、作者、标签、许可证等），**不放项目代码**。
- `projects/*.json` 归各作者所有，仅按 [`OWNERSHIP.md`](../OWNERSHIP.md) 的展示许可使用，不在仓库 MIT 许可范围内。
- 每条记录的字段校验见 [`scripts/lib/validate-core.mjs`](../scripts/lib/validate-core.mjs)。
