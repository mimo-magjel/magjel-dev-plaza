<div align="center">

# 创新公告板

**把作品贴出来，把权利留给自己。**

一个由作者自主投稿的原创项目公告板。这里只登记「是什么、在哪里、作者是谁」。

[提交项目](https://github.com/mimo-magjel/magjel-dev-plaza/issues/new?template=project-submission.yml) · [浏览公告板](BOARD.md) · [权利声明](OWNERSHIP.md) · [投稿指南](CONTRIBUTING.md)

</div>

---

## 📌 最新收录

<!-- BOARD:START -->
| 项目 | 一句话介绍 | 作者 | 标签 |
| --- | --- | --- | --- |
| **[Magjel Dev Plaza 创新公告板](https://github.com/mimo-magjel/magjel-dev-plaza)** | 把作品贴出来，把权利留给自己的作者项目公告板。 | [@mimo-magjel](https://github.com/mimo-magjel) | 开发者工具 |

共 **1** 个项目 · [查看完整公告板](https://github.com/mimo-magjel/magjel-dev-plaza/blob/main/BOARD.md) · [网页版公告板](https://mimo-magjel.github.io/magjel-dev-plaza/) · [提交项目](https://github.com/mimo-magjel/magjel-dev-plaza/issues/new?template=project-submission.yml)
<!-- BOARD:END -->

## 这个社区是什么

**一个公开的展示橱窗，而不是一个收编代码的地方。**

- 作者自己提交自己的项目，合规则自动出现在公告板上。
- 公告板只保存一条**指向原仓库的条目**：名称、一句话介绍、作者、标签、许可证、链接。
- 不 fork、不镜像、不搬运代码，不要求签 CLA，不改变项目的许可证。

## 所有权：你的还是你的

| 东西 | 归谁 |
| --- | --- |
| 项目代码、文档、设计、商标 | **作者**（或项目自身许可证规定的权利人） |
| 项目采用什么许可证 | **作者**在自己的仓库里决定 |
| 你提交的条目信息 | **作者**所有，仅授权本社区用于展示 |
| 公告板的脚本、模板和站点 | 社区，MIT |

投稿只是允许社区**把你的条目贴出来**。你随时可以申请更正或下架。完整规则见 [OWNERSHIP.md](OWNERSHIP.md)。

## 如何投稿

1. 确认项目仓库是公开的，并在仓库里写清许可证（或明确的「保留所有权利」声明）。
2. 点击 **[提交项目](https://github.com/mimo-magjel/magjel-dev-plaza/issues/new?template=project-submission.yml)**，填写 issue 表单。
3. 机器人会检查并处理：提交者是仓库所有者或公开组织成员、信息合规时，会自动收录并关闭 issue。

需要补充时，issue 会收到 `needs-info` 标签和修改提示——直接编辑 issue 保存即可，机器人会再次检查。组织仓库的成员身份未公开时，由维护者核验后添加 `accepted` 标签放行。

[完整投稿指南 →](CONTRIBUTING.md) · [申请下架 →](https://github.com/mimo-magjel/magjel-dev-plaza/issues/new?template=listing-change.yml)

## 公告板如何自动运转

```text
作者提交 issue
      │
      ▼
scripts/accept-issue.mjs ── 校验表单、公开仓库、提交者身份
      │
      ├─ 不通过 → 评论原因 + needs-info（改完保存即可重试）
      │
      ▼ 通过
projects/<owner>--<repo>.json（只保存展示信息）
      │
      ▼ npm run build
README.md「最新收录」+ BOARD.md + site/data.json（GitHub Pages 公告板）
```

- 收录信息在 [`projects/`](projects/) 下，一个仓库一条 JSON。
- 公告板页面是 [`BOARD.md`](BOARD.md) 和可选的 GitHub Pages 静态站点（[`site/`](site/)）。
- 规则与自动检查在 [`scripts/`](scripts/)、[`.github/workflows/`](.github/workflows/)。
- 维护者请读 [MAINTAINERS.md](MAINTAINERS.md)，首次发布请看 [SETUP.md](SETUP.md)。

## 许可证

- 本仓库自己的脚本、模板、文档：MIT，见 [LICENSE](LICENSE)。
- `projects/*.json` 条目元数据：归各作者，仅按 [OWNERSHIP.md](OWNERSHIP.md) 的展示许可使用，**不在 MIT 授权范围内**。
- 每个被收录的项目：适用它自己仓库中的许可证。
