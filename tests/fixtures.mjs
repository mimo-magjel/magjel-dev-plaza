import {
  CHANGE_LABELS,
  CHANGE_REQUEST_TYPES,
  SUBMISSION_LABELS,
} from '../scripts/lib/issue-form.mjs';

export const CONFIG = {
  name: '创新公告板',
  tagline: '把作品贴出来，把权利留给自己。',
  description: '一个由作者自主投稿、只登记作品信息的原创项目公告板。',
  owner: 'mimo-magjel',
  repo: 'magjel-dev-plaza',
  defaultBranch: 'main',
  latestLimit: 8,
  tags: ['AI 与机器学习', '开发者工具', '硬件与机器人', '科学计算', '设计与人机交互', '学习与教育', '其他'],
};

export function makeRecord(overrides = {}) {
  return {
    repo: 'alice/tiny-notes',
    name: 'Tiny Notes',
    tagline: '一张会自己整理的便签纸。',
    description: 'Tiny Notes 是一个本地优先的便签工具，帮你把零散想法收成一张张清楚的小卡片。',
    author: 'alice',
    tags: ['开发者工具'],
    license: 'MIT',
    added_at: '2026-12-01',
    issue: 'https://github.com/mimo-magjel/magjel-dev-plaza/issues/12',
    submitted_by: 'alice',
    ...overrides,
  };
}

export function submissionBody(overrides = {}) {
  const defaults = {
    [SUBMISSION_LABELS.name]: 'Tiny Notes',
    [SUBMISSION_LABELS.repo]: 'https://github.com/alice/tiny-notes',
    [SUBMISSION_LABELS.tagline]: '一张会自己整理的便签纸。',
    [SUBMISSION_LABELS.description]:
      'Tiny Notes 是一个本地优先的便签工具，帮你把零散想法收成一张张清楚的小卡片。',
    [SUBMISSION_LABELS.author]: 'alice',
    [SUBMISSION_LABELS.tags]: '开发者工具',
    [SUBMISSION_LABELS.license]: 'MIT',
    [SUBMISSION_LABELS.homepage]: '_No response_',
    [SUBMISSION_LABELS.confirmation]:
      '- [X] 我是该项目的作者，或已获得作者的明确授权来提交。\n- [X] 我同意社区仅为展示本条信息而发布上述内容；这不转让任何项目权利。',
  };
  const values = { ...defaults, ...overrides };
  return Object.values(SUBMISSION_LABELS)
    .filter((label) => values[label] !== null && values[label] !== undefined)
    .map((label) => `### ${label}\n\n${values[label]}`)
    .join('\n\n');
}

export function changeBody(overrides = {}) {
  const defaults = {
    [CHANGE_LABELS.requestType]: CHANGE_REQUEST_TYPES.removal,
    [CHANGE_LABELS.repo]: 'https://github.com/alice/tiny-notes',
    [CHANGE_LABELS.details]: '_No response_',
    [CHANGE_LABELS.confirmation]: '- [X] 我是该仓库的所有者或原投稿人，或已获得作者授权来提交此申请。',
  };
  const values = { ...defaults, ...overrides };
  return Object.values(CHANGE_LABELS)
    .filter((label) => values[label] !== null && values[label] !== undefined)
    .map((label) => `### ${label}\n\n${values[label]}`)
    .join('\n\n');
}
