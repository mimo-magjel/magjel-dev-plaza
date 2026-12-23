import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import {
  BOARD_END,
  BOARD_START,
  escapeMarkdown,
  renderBoard,
  renderLatestBoard,
  renderSiteData,
  replaceBoardSection,
} from '../scripts/lib/board.mjs';
import { loadRegistry, sortRecords } from '../scripts/lib/registry.mjs';
import { CONFIG, makeRecord } from './fixtures.mjs';

const record = makeRecord();
const newer = makeRecord({
  repo: 'bob/solar-oven',
  name: 'Solar Oven',
  tagline: '用阳光烤出第一炉面包的硬件设计。',
  description: 'Solar Oven 是一个适合周末动手的太阳能烤箱设计，包含图纸、物料表和测试记录。',
  author: 'bob',
  tags: ['硬件与机器人', '其他'],
  license: 'CERN-OHL-S-2.0',
  added_at: '2026-12-02',
  issue: 'https://github.com/mimo-magjel/magjel-dev-plaza/issues/13',
  submitted_by: 'bob',
});

test('the latest board shows newest records first and respects latestLimit', () => {
  const limited = { ...CONFIG, latestLimit: 1 };
  const markdown = renderLatestBoard([newer, record], limited);
  assert.match(markdown, /Solar Oven/);
  assert.doesNotMatch(markdown, /Tiny Notes/);
  assert.match(markdown, /共 \*\*2\*\* 个项目/);
  assert.match(markdown, /BOARD\.md/);
  assert.match(markdown, /https:\/\/github\.com\/mimo-magjel\/magjel-dev-plaza\/issues\/new\?template=project-submission\.yml/);
});

test('an empty board has a friendly call to action', () => {
  const latest = renderLatestBoard([], CONFIG);
  assert.match(latest, /还没有收录项目/);
  assert.match(latest, /issues\/new\?template=project-submission\.yml/);
  assert.match(renderBoard([], CONFIG), /第一个就是你/);
});

test('author-provided Markdown cannot break out of the board table', () => {
  const tricky = makeRecord({
    name: 'Widget *Pro* | [x](https://evil.test)',
    tagline: 'danger *bold* | <script>alert(1)</script>',
  });
  const markdown = renderBoard([tricky], CONFIG);
  assert.ok(markdown.includes('\\[x\\](https'));
  assert.ok(markdown.includes('\\<script\\>'));
  assert.ok(markdown.includes('\\*Pro\\*'));
  assert.ok(markdown.includes('\\|'));
  assert.doesNotMatch(markdown, /(?<!\\)\]\(https:\/\/evil\.test\)/);
  assert.equal(escapeMarkdown('a|b*c'), 'a\\|b\\*c');
  assert.equal(escapeMarkdown('line1\nline2'), 'line1 line2');
});

test('the full board lists license and added date for each record', () => {
  const markdown = renderBoard([newer, record], CONFIG);
  assert.match(markdown, /^# 创新公告板 · 全部收录/m);
  assert.match(markdown, /共 \*\*2\*\* 个项目/);
  assert.match(markdown, /CERN-OHL-S-2\.0/);
  assert.match(markdown, /2026-12-01/);
  assert.match(markdown, /@bob/);
  assert.match(markdown, /https:\/\/github\.com\/bob\/solar-oven/);
  assert.match(markdown, /OWNERSHIP\.md/);
});

test('replaceBoardSection only touches the marked section', () => {
  const readme = `# Title\n\n${BOARD_START}\nold content\n${BOARD_END}\n\n## Footer\nkeep me`;
  const result = replaceBoardSection(readme, 'new **content**');
  assert.equal(result, `# Title\n\n${BOARD_START}\nnew **content**\n${BOARD_END}\n\n## Footer\nkeep me`);
  assert.throws(() => replaceBoardSection('no markers', 'x'), /BOARD:START/);
});

test('renderSiteData produces plain data with safe URLs and sortable dates', () => {
  const data = renderSiteData([newer, record], CONFIG);
  assert.equal(data.site.name, CONFIG.name);
  assert.equal(data.site.links.submit, 'https://github.com/mimo-magjel/magjel-dev-plaza/issues/new?template=project-submission.yml');
  assert.equal(data.tags.length, CONFIG.tags.length);
  assert.equal(data.projects.length, 2);
  const tiny = data.projects.find((project) => project.repo === record.repo);
  assert.equal(tiny.repoUrl, 'https://github.com/alice/tiny-notes');
  assert.equal(tiny.authorUrl, 'https://github.com/alice');
  assert.equal(tiny.ogImage, 'https://opengraph.githubassets.com/1/alice/tiny-notes');
  assert.equal(tiny.addedAt, '2026-12-01');
  assert.equal(tiny.homepage, null);
  assert.equal(data.projects[0].repo, newer.repo);
});

test('sortRecords is deterministic for equal dates', () => {
  const sorted = sortRecords([
    makeRecord({ repo: 'zed/z' }),
    makeRecord({ repo: 'amy/a', name: 'A' }),
    newer,
  ]);
  assert.deepEqual(
    sorted.map((item) => item.repo),
    ['bob/solar-oven', 'amy/a', 'zed/z'],
  );
});

test('loadRegistry reads valid files and reports filename / duplicate / JSON errors', () => {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'innovation-board-registry-'));
  const projects = path.join(dir, 'projects');
  mkdirSync(projects);
  writeFileSync(path.join(projects, 'alice--tiny-notes.json'), JSON.stringify(record));

  let result = loadRegistry(dir, CONFIG);
  assert.deepEqual(result.errors, []);
  assert.equal(result.records.length, 1);

  writeFileSync(path.join(projects, 'wrong-name.json'), JSON.stringify(newer));
  result = loadRegistry(dir, CONFIG);
  assert.ok(result.errors.some((error) => error.includes('文件名应为')));
  assert.equal(result.records.length, 2);

  writeFileSync(path.join(projects, 'broken.json'), '{ not json');
  result = loadRegistry(dir, CONFIG);
  assert.ok(result.errors.some((error) => error.includes('不是合法的 JSON')));

  writeFileSync(path.join(projects, 'bob--solar-oven.json'), JSON.stringify(newer));
  writeFileSync(path.join(projects, 'bob--solar-oven-copy.json'), JSON.stringify(newer));
  result = loadRegistry(dir, CONFIG);
  assert.ok(result.errors.some((error) => error.includes('不能重复')));
});
