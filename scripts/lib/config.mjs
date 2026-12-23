import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { OWNER_PATTERN, REPO_PATTERN } from './validate-core.mjs';

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
export const CONFIG_FILE = 'community.config.json';

export function validateConfig(config) {
  const errors = [];
  if (!config || typeof config !== 'object' || Array.isArray(config)) {
    return ['community.config.json 必须是一个 JSON 对象。'];
  }

  if (typeof config.name !== 'string' || config.name.trim().length < 2) {
    errors.push('name 必须是非空字符串。');
  }
  if (typeof config.tagline !== 'string' || config.tagline.trim().length < 2) {
    errors.push('tagline 必须是非空字符串。');
  }
  if (typeof config.description !== 'string' || config.description.trim().length < 2) {
    errors.push('description 必须是非空字符串。');
  }
  if (typeof config.owner !== 'string' || !OWNER_PATTERN.test(config.owner)) {
    errors.push('owner 必须是合法的 GitHub 用户名或组织名。');
  }
  if (
    typeof config.repo !== 'string' ||
    !REPO_PATTERN.test(config.repo) ||
    config.repo.toLowerCase().endsWith('.git')
  ) {
    errors.push('repo 必须是合法的 GitHub 仓库名。');
  }
  if (
    typeof config.defaultBranch !== 'string' ||
    !/^[A-Za-z0-9._/-]+$/.test(config.defaultBranch) ||
    config.defaultBranch.includes('..')
  ) {
    errors.push('defaultBranch 必须是合法的 git 分支名。');
  }
  if (!Number.isInteger(config.latestLimit) || config.latestLimit < 1 || config.latestLimit > 50) {
    errors.push('latestLimit 必须是 1–50 的整数。');
  }
  if (!Array.isArray(config.tags) || config.tags.length === 0) {
    errors.push('tags 必须是非空数组。');
  } else {
    const seen = new Set();
    for (const tag of config.tags) {
      if (typeof tag !== 'string' || tag.trim().length === 0 || tag.length > 24) {
        errors.push('tags 中的每一项都必须是 1–24 个字符的字符串。');
        break;
      }
      const key = tag.toLowerCase();
      if (seen.has(key)) errors.push(`tags 中存在重复标签：${tag}`);
      seen.add(key);
    }
  }

  return errors;
}

export function loadConfig(root = ROOT) {
  const file = path.join(root, CONFIG_FILE);
  let config;
  try {
    config = JSON.parse(readFileSync(file, 'utf8'));
  } catch (error) {
    throw new Error(`无法读取 community.config.json：${error.message}`);
  }
  const errors = validateConfig(config);
  if (errors.length > 0) {
    throw new Error(`community.config.json 无效：\n- ${errors.join('\n- ')}`);
  }
  return config;
}

export function boardLinks(config) {
  const owner = config.owner;
  const repo = config.repo;
  const branch = config.defaultBranch;
  const base = `https://github.com/${owner}/${repo}`;
  const site =
    repo.toLowerCase() === `${owner.toLowerCase()}.github.io`
      ? `https://${owner.toLowerCase()}.github.io/`
      : `https://${owner.toLowerCase()}.github.io/${repo}/`;

  return {
    repo: base,
    issues: `${base}/issues`,
    submit: `${base}/issues/new?template=project-submission.yml`,
    change: `${base}/issues/new?template=listing-change.yml`,
    readme: `${base}/blob/${branch}/README.md`,
    board: `${base}/blob/${branch}/BOARD.md`,
    ownership: `${base}/blob/${branch}/OWNERSHIP.md`,
    contributing: `${base}/blob/${branch}/CONTRIBUTING.md`,
    license: `${base}/blob/${branch}/LICENSE`,
    site,
    rawProjects: `${base}/tree/${branch}/projects`,
  };
}

export function todayUtc(now = new Date()) {
  return now.toISOString().slice(0, 10);
}
