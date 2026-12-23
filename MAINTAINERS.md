# 维护者手册

这份文档说明公告板如何运转，以及需要人来做的那一小部分。

## 日常工作

绝大多数投稿不需要人工操作：`accept-submission` workflow 会在 issue 创建或作者编辑后自动校验并收录。

| 标签 | 含义 | 谁来处理 |
| --- | --- | --- |
| `needs-info` | 表单没填对、字段不合格或仓库不可公开访问，机器人已评论具体原因 | 作者编辑 issue 即可重试 |
| `needs-verification` | 内容没问题，但提交者不是仓库所有者/公开组织成员，需要核验身份 | 维护者 |
| `published` | 已收录 | 自动 |
| `accepted` | **人工放行标记**：给 `needs-verification` 的 issue 加上它，会触发机器人再次检查并收录 | 维护者 |
| `rights-request` | 与下架/更正/权利有关的非下架请求 | 维护者 |
| `submission` | issue 表单自带的分类标签 | 自动 |

> 如果仓库里还没有 `accepted` 等标签：机器人第一次运行时（处理第一个投稿时）会自动创建全部标签。也可以手动创建。

### 核验后收录

1. 打开带 `needs-verification` 的投稿 issue，确认作者身份（例如到项目 README、主页或组织成员列表确认）。
2. 确认无误后，给 issue 加上 `accepted` 标签。
3. workflow 再次运行，按正常流程校验、收录、评论并关闭 issue。

`accepted` 会跳过「提交者 = 仓库所有者 / 公开组织成员」这一项检查。**加标签前请确实核验过**；其他校验（字段、仓库公开性）仍然生效。

### 下架 / 更正

- 仓库所有者或原提交者使用「申请下架 / 更正」表单时，机器人会自动删除条目并重生成公告板。
- 你本人也可以直接改：删除 `projects/<owner>--<repo>.json`，运行 `npm run build`，提交改动。或在 issue 被标记后手动处理。
- 涉及侵权/权属争议：**先下架再核实**；在 issue 里留下处理记录。
- 更新条目不必手工编辑 JSON——重新提交同一个仓库即可。

### 修改规则与生成内容

- 站点名称、标语、标签列表都在 [`community.config.json`](community.config.json)；改完运行 `npm run build`。
- 换账号/组织或仓库名请用 `npm run rename -- <新owner> <新repo>`：它会同步 config、文档里的链接、生成物。只改 config 不会更新静态文档里的链接。
- 改完任何 `projects/*.json` 后运行 `npm run build`；再运行 `npm run check` 确认校验通过。
- 请只在 `projects/` 的 PR 中审查**公开信息**；不要把代码复制进本仓库。
- 加急/例外处理时，可直接编辑 `projects/*.json`（保持字段完整）后提交 PR，CI 会校验并检查生成物是否同步。

## 自动流程一览

| 文件 | 触发 | 作用 |
| --- | --- | --- |
| `.github/workflows/accept-submission.yml` | issue opened / edited / labeled | 校验投稿、自动收录、处理下架申请 |
| `.github/workflows/ci.yml` | PR 与 push | 测试、校验 `projects/`、检查公告板是否最新 |
| `.github/workflows/pages.yml` | push / 手动 | 把 `site/` 发布到 GitHub Pages |
| `.github/workflows/setup-labels.yml` | 手动 | 一次创建全部标签 |
| `scripts/accept-issue.mjs` | 由 workflow 调用 | 解析 issue 表单、调用 GitHub API、写条目并提交 |
| `scripts/build-board.mjs` | `npm run build` | 生成 README 最新收录、`BOARD.md`、`site/data.json` |
| `scripts/validate.mjs` | `npm run validate` | 校验全部条目 |

收录流程：

1. 机器人读取 issue，判定是「投稿」还是「下架/更正」。
2. 校验字段、仓库公开性、提交者身份。
3. 通过后写入 `projects/<owner>--<repo>.json`（仓库名小写，`/` 换成 `--`）。
4. 运行构建脚本，把 `README.md`、`BOARD.md`、`site/data.json` 一起提交到默认分支。
5. 评论结果、打标签、关闭 issue。如果 GitHub Pages 已开启，会通过 `workflow_dispatch` 触发一次站点重新部署。

并发是串行的（workflow 的 concurrency group 为 `innovation-board`）。如果 push 冲突，重跑该 workflow 即可。

## 本地运行

需要 Node.js 20+，没有第三方依赖，不需要 `npm install`。

```bash
npm test           # 单元测试
npm run validate   # 校验 projects/*.json 与配置
npm run build      # 重新生成 README、BOARD.md、site/data.json
npm run check      # 校验 + 检查生成物是否最新
```

本地预览公告板站点：

```bash
cd site && python3 -m http.server 8000
# http://localhost:8000
```

## 安全与权限

- workflow 使用内置 `GITHUB_TOKEN`，没有存储任何个人令牌。权限按 workflow 最小化授予。
- 机器人只把 issue 内容当**数据**：不执行其中任何文本，不做 shell 拼接；仓库链接经正则解析后才拼接 API 路径。
- 自动收录只对公开仓库生效；私密仓库请勿提交（机器人无法读取）。
- `accepted` 标签等于人工审核放行，请审慎授予。
- 收到权利投诉但无法立刻判断时，先移除条目、保留 issue，再核实。

## 应急关闭自动收录

如果出现大量垃圾投稿：

- 在 Actions 中停用 `accept-submission` workflow；或
- 把 `.github/workflows/accept-submission.yml` 的触发先改为仅 `labeled`（只处理人工加 `accepted` 的 issue）。

之后恢复按正常流程处理即可。已经写入的条目可在 `projects/` 中删除并重新构建。
