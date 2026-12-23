#!/usr/bin/env node
/**
 * Move the board to another GitHub account/organisation or repository name.
 *
 * Usage: npm run rename -- <new-owner> <new-repo>
 *
 * Updates community.config.json, the absolute links in root Markdown docs,
 * then rebuilds README.md / BOARD.md / site/data.json.
 */
import { execFileSync } from 'node:child_process';
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';

import { boardLinks, CONFIG_FILE, loadConfig, ROOT, validateConfig } from './lib/config.mjs';

const [newOwner, newRepo] = process.argv.slice(2).filter((arg) => !arg.startsWith('--'));
if (!newOwner || !newRepo) {
  console.error('用法：npm run rename -- <new-owner> <new-repo>');
  console.error('例如：npm run rename -- my-community innovation-board');
  process.exit(1);
}

const root = path.resolve(process.env.BOARD_ROOT || ROOT);
const config = loadConfig(root);
const next = { ...config, owner: newOwner, repo: newRepo };
const errors = validateConfig(next);
if (errors.length > 0) {
  console.error('❌ 新的 owner / repo 无效：');
  for (const error of errors) console.error(`- ${error}`);
  process.exit(1);
}

if (next.owner === config.owner && next.repo === config.repo) {
  console.log('✅ owner / repo 没有变化。');
  process.exit(0);
}

const oldSlug = `${config.owner}/${config.repo}`;
const newSlug = `${next.owner}/${next.repo}`;
const oldLinks = boardLinks(config);
const newLinks = boardLinks(next);

let changedFiles = 0;
for (const file of readdirSync(root).filter((name) => name.endsWith('.md'))) {
  const full = path.join(root, file);
  const before = readFileSync(full, 'utf8');
  let after = before.split(oldSlug).join(newSlug);
  after = after.split(oldLinks.site).join(newLinks.site);
  if (after !== before) {
    writeFileSync(full, after, 'utf8');
    changedFiles += 1;
    console.log(`  updated ${file}`);
  }
}

writeFileSync(path.join(root, CONFIG_FILE), `${JSON.stringify(next, null, 2)}\n`, 'utf8');

execFileSync(process.execPath, [path.join(root, 'scripts', 'build-board.mjs')], {
  cwd: root,
  env: { ...process.env, BOARD_ROOT: root },
  stdio: 'inherit',
});

console.log(`✅ 已从 ${oldSlug} 切换到 ${newSlug}（更新了 ${changedFiles} 个文档）。`);
console.log('请记得在 GitHub 上创建或改名仓库，并更新 git remote；如果首页地址变化，可在仓库 About 中更新链接。');
