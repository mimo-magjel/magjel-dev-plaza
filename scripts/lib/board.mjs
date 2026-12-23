import { boardLinks } from './config.mjs';

export const BOARD_START = '<!-- BOARD:START -->';
export const BOARD_END = '<!-- BOARD:END -->';

/** Escape arbitrary author-provided text for inline use in Markdown tables. */
export function escapeMarkdown(value) {
  return String(value ?? '')
    .replace(/\\/g, '\\\\')
    .replace(/([`*_{}\[\]<>|~])/g, '\\$1')
    .replace(/\r?\n/g, ' ');
}

function repoUrl(record) {
  return `https://github.com/${record.repo}`;
}

function authorLink(record) {
  return `[@${record.author}](https://github.com/${record.author})`;
}

function tagsCell(record) {
  return record.tags.map((tag) => escapeMarkdown(tag)).join(' · ');
}

function renderLatest(records, config) {
  const links = boardLinks(config);
  if (records.length === 0) {
    return [
      '_还没有收录项目——[来投第一个](' + links.submit + ')。_',
      '',
      `公告板共 **0** 个项目。`,
    ].join('\n');
  }

  const latest = records.slice(0, config.latestLimit);
  const rows = latest.map(
    (record) =>
      `| **[${escapeMarkdown(record.name)}](${repoUrl(record)})** | ${escapeMarkdown(record.tagline)} | ${authorLink(record)} | ${tagsCell(record)} |`,
  );

  return [
    '| 项目 | 一句话介绍 | 作者 | 标签 |',
    '| --- | --- | --- | --- |',
    ...rows,
    '',
    `共 **${records.length}** 个项目${records.length > latest.length ? `，这里展示最新 ${latest.length} 个` : ''} · [查看完整公告板](${links.board}) · [网页版公告板](${links.site}) · [提交项目](${links.submit})`,
  ].join('\n');
}

export function renderLatestBoard(records, config) {
  return renderLatest(records, config);
}

export function renderBoard(records, config) {
  const links = boardLinks(config);
  const header = [
    '<!-- 本文件由 scripts/build-board.mjs 自动生成，请勿手动编辑。 -->',
    '<!-- 修改 projects/ 下的条目后运行 npm run build 即可重新生成。 -->',
    '',
    `# ${escapeMarkdown(config.name)} · 全部收录`,
    '',
    `> ${escapeMarkdown(config.tagline)}`,
    '',
    escapeMarkdown(config.description),
    '',
    `共 **${records.length}** 个项目。项目与全部权利归各作者所有；本公告板只登记公开的作品信息，并链接回作者自己的仓库。 · [权利声明](OWNERSHIP.md) · [投稿指南](CONTRIBUTING.md)`,
    '',
    `[← 返回首页](README.md) · [提交项目](${links.submit}) · [申请下架 / 更正](${links.change}) · [网页版公告板](${links.site})`,
    '',
  ];

  if (records.length === 0) {
    header.push('## 全部项目', '', '_还没有收录项目——第一个就是你。_', '');
  } else {
    header.push(
      '## 全部项目',
      '',
      '| 项目 | 一句话介绍 | 作者 | 标签 | 许可证 | 收录日期 |',
      '| --- | --- | --- | --- | --- | --- |',
      ...records.map(
        (record) =>
          `| **[${escapeMarkdown(record.name)}](${repoUrl(record)})** | ${escapeMarkdown(record.tagline)} | ${authorLink(record)} | ${tagsCell(record)} | ${escapeMarkdown(record.license)} | ${record.added_at} |`,
      ),
      '',
    );
  }

  header.push(
    '---',
    '',
    '所有条目按收录日期从新到旧排列。新增、更新与下架由投稿流程处理；想加入？[提交项目](' +
      links.submit +
      ')。',
    '',
  );

  return header.join('\n');
}

export function replaceBoardSection(readme, latestMarkdown) {
  const start = readme.indexOf(BOARD_START);
  const end = readme.indexOf(BOARD_END);
  if (start === -1 || end === -1 || end < start) {
    throw new Error('README.md 中缺少 <!-- BOARD:START --> / <!-- BOARD:END --> 标记。');
  }
  const before = readme.slice(0, start);
  const after = readme.slice(end + BOARD_END.length);
  return `${before}${BOARD_START}\n${latestMarkdown.trim()}\n${BOARD_END}${after}`;
}

export function renderSiteData(records, config) {
  const links = boardLinks(config);
  return {
    site: {
      name: config.name,
      tagline: config.tagline,
      description: config.description,
      repository: links.repo,
      links: {
        repo: links.repo,
        issues: links.issues,
        submit: links.submit,
        change: links.change,
        ownership: links.ownership,
        contributing: links.contributing,
        license: links.license,
        board: links.board,
        site: links.site,
      },
    },
    tags: config.tags,
    projects: records.map((record) => {
      const repo = `https://github.com/${record.repo}`;
      const entry = {
        repo: record.repo,
        repoUrl: repo,
        name: record.name,
        tagline: record.tagline,
        description: record.description,
        author: record.author,
        authorUrl: `https://github.com/${record.author}`,
        tags: record.tags,
        license: record.license,
        homepage: record.homepage ?? null,
        addedAt: record.added_at,
        updatedAt: record.updated_at ?? null,
        issueUrl: record.issue,
        ogImage: `https://opengraph.githubassets.com/1/${record.repo}`,
      };
      return entry;
    }),
  };
}

export function stringifySiteData(data) {
  return `${JSON.stringify(data, null, 2)}\n`;
}
