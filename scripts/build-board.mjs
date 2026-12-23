#!/usr/bin/env node
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';

import { loadConfig, ROOT } from './lib/config.mjs';
import { loadRegistry } from './lib/registry.mjs';
import {
  renderBoard,
  renderLatestBoard,
  renderSiteData,
  replaceBoardSection,
  stringifySiteData,
} from './lib/board.mjs';

const check = process.argv.includes('--check');
const root = path.resolve(process.env.BOARD_ROOT || ROOT);

const config = loadConfig(root);
const { records, errors } = loadRegistry(root, config);
if (errors.length > 0) {
  console.error('❌ projects/ 中有条目未通过校验：');
  for (const error of errors) console.error(`- ${error}`);
  process.exit(1);
}

const readmePath = path.join(root, 'README.md');
const readme = readFileSync(readmePath, 'utf8');
const expected = new Map([
  ['README.md', replaceBoardSection(readme, renderLatestBoard(records, config))],
  ['BOARD.md', renderBoard(records, config)],
  ['site/data.json', stringifySiteData(renderSiteData(records, config))],
]);

if (check) {
  const stale = [];
  for (const [file, content] of expected) {
    const full = path.join(root, file);
    if (!existsSync(full) || readFileSync(full, 'utf8') !== content) stale.push(file);
  }
  if (stale.length > 0) {
    console.error('❌ 以下生成物不是最新的：');
    for (const file of stale) console.error(`- ${file}`);
    console.error('请运行 `npm run build` 后重新提交。');
    process.exit(1);
  }
  console.log(`✅ 生成物已是最新（${records.length} 个项目）。`);
  process.exit(0);
}

for (const [file, content] of expected) {
  const full = path.join(root, file);
  writeFileSync(full, content, 'utf8');
}
console.log(`✅ 已生成 README.md、BOARD.md 与 site/data.json（${records.length} 个项目）。`);
