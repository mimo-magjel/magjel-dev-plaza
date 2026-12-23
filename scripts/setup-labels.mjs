#!/usr/bin/env node
import { createGitHubClient } from './lib/github.mjs';
import { ALL_LABELS } from './lib/labels.mjs';

const { GITHUB_TOKEN, GITHUB_REPOSITORY } = process.env;
if (!GITHUB_TOKEN || !GITHUB_REPOSITORY) {
  console.error('请在 GitHub Actions 中运行本脚本，或设置 GITHUB_TOKEN 与 GITHUB_REPOSITORY 环境变量。');
  process.exit(1);
}

const gh = createGitHubClient({ token: GITHUB_TOKEN, repository: GITHUB_REPOSITORY });
await gh.ensureLabels(ALL_LABELS);
console.log(`✅ 标签已就绪：${ALL_LABELS.map((label) => label.name).join('、')}`);
