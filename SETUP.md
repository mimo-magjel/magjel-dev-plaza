# 首次发布清单

按下面顺序操作，大约 10 分钟，就能让公告板在 GitHub 上自主运转。

> 当前配置默认使用 `mimo-magjel/magjel-dev-plaza` 这个仓库地址。如果你想换账号、组织或仓库名，在仓库根目录运行 `npm run rename -- <新owner> <新repo>`：它会修改 [`community.config.json`](community.config.json)、同步文档里的链接并重新生成公告板。（不要只改 config 里的 owner/repo——静态文档里的链接不会跟着变。）

## 1. 创建公开仓库

在 GitHub 上新建一个 **Public** 仓库（不要勾选 README、.gitignore、License，避免冲突），然后推送本目录：

```bash
git init -b main
git add .
git commit -m "feat: launch the author-owned innovation board"
git remote add origin git@github.com:mimo-magjel/magjel-dev-plaza.git
git push -u origin main
```

也可以用 GitHub CLI：

```bash
gh repo create mimo-magjel/magjel-dev-plaza --public --source=. --remote=origin --push
```

如果要放在一个**社区组织**下，建议新建一个 organization（例如 `your-community`），把 `community.config.json` 改成 `"owner": "your-community"`，并重新 `npm run build` 后再提交。组织仓库的成员投稿时，需要是**公开成员**才能自动通过；否则由维护者核验并加 `accepted` 标签。

## 2. 打开 Issues

仓库 **Settings → Features → Issues** 保持开启（新仓库默认开启）。投稿入口链接已经在 README 和站点里生成。

## 3. 允许 Actions 写入

**Settings → Actions → General**：

- Workflow permissions 选 **Read and write permissions**（机器人需要推送条目和生成物）。
- 保存。
- 如果之后给 `main` 开启分支保护，记得允许 GitHub Actions 绕过，或不要要求机器人通过 PR 才能提交，否则自动收录会推送失败。

workflow 里已经按最小权限声明了 `contents: write`、`issues: write`、`actions: write`，不需要任何 Personal Access Token，也不需要配置 Secrets。

## 4. 开启 GitHub Pages（可选，但推荐）

**Settings → Pages → Build and deployment → Source** 选 **GitHub Actions**。

推送后 `.github/workflows/pages.yml` 会发布 `site/`。站点地址通常是：

`https://mimo-magjel.github.io/magjel-dev-plaza/`

它是一张可搜索、可筛选的公告板卡片墙，数据来自 `site/data.json`；README 和 `BOARD.md` 仍然是纯 Markdown 版本，不需要 Pages 也能用。

## 5. 初始化标签（可选）

Actions → **Setup labels** → Run workflow。也可以跳过：机器人第一次处理投稿时会自动创建需要的标签。

## 6. 试试第一次投稿

用你自己的一个公开仓库按「[提交项目]」模板填一份 issue。预期结果：

- 机器人评论并自动把条目写进 `projects/`；
- `README.md`、`BOARD.md`、`site/data.json` 自动更新并提交；
- issue 被打上 `published` 标签并关闭；
- 若开启了 Pages，稍等一两分钟页面会出现卡片。

如果只想先人工检查每一步，可在 Settings 里停用 `accept-submission` workflow，确认流程后再启用。

## 发布后检查清单

- [ ] 仓库是 Public，Issues 已开启
- [ ] Actions → General → Workflow permissions 为 Read and write
- [ ] Settings → Pages → Source 为 GitHub Actions（若想用网页版公告板）
- [ ] `community.config.json` 里的 owner/repo 与实际仓库一致
- [ ] 实际链接测试：README 的「提交项目」「申请下架」能打开对应 issue 表单
- [ ] 仓库 About 里填上描述和 topics（如 `community`, `innovation`, `showcase`, `open-source`）
- [ ] 可选：在仓库首页把 `BOARD.md` 和站点链接放进 About website

## 自定义

- 改名、换标语：编辑 `community.config.json` → `npm run build`
- 改标签列表：同时改 `community.config.json` 的 `tags` 和 `.github/ISSUE_TEMPLATE/project-submission.yml` 的标签选项 → `npm run build`（测试会检查两者一致）
- 改投稿规则：编辑 `CONTRIBUTING.md` / `OWNERSHIP.md`
- 改机器人行为：`scripts/` 与 `.github/workflows/`
- 重新生成公告板：`npm run build`
