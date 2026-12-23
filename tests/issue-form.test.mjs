import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  CHANGE_REQUEST_TYPES,
  detectIssueKind,
  parseChangeIssue,
  parseCheckboxes,
  parseListAnswer,
  parseSections,
  parseSubmissionIssue,
  SUBMISSION_LABELS,
} from '../scripts/lib/issue-form.mjs';
import { loadConfig } from '../scripts/lib/config.mjs';
import { changeBody, submissionBody } from './fixtures.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

test('detects a submission form and parses every field', () => {
  const parsed = parseSubmissionIssue(submissionBody());
  assert.equal(detectIssueKind(submissionBody()), 'submission');
  assert.equal(parsed.name, 'Tiny Notes');
  assert.equal(parsed.repoUrl, 'https://github.com/alice/tiny-notes');
  assert.equal(parsed.tagline, '一张会自己整理的便签纸。');
  assert.match(parsed.description, /本地优先的便签工具/);
  assert.equal(parsed.author, 'alice');
  assert.deepEqual(parsed.tags, ['开发者工具']);
  assert.equal(parsed.license, 'MIT');
  assert.equal(parsed.homepage, '');
  assert.equal(parsed.confirmations.length, 2);
  assert.equal(parsed.confirmations.every((box) => box.checked), true);
});

test('handles CRLF, extra blank lines and multi-line descriptions', () => {
  const body = submissionBody({
    [SUBMISSION_LABELS.description]: '第一段。\r\n\r\n第二段。\r\n### 一个不知名的标题\r\n第三段。',
  }).replace(/\n/g, '\r\n');
  const parsed = parseSubmissionIssue(body);
  assert.match(parsed.description, /第一段/);
  assert.match(parsed.description, /### 一个不知名的标题/);
  assert.match(parsed.description, /第三段/);
});

test('unwraps the code fence GitHub adds to a render:text textarea', () => {
  const description =
    'Tiny Notes 是一个本地优先的便签工具，帮你把零散想法收成一张张清楚的小卡片。';
  const fenced = parseSubmissionIssue(
    submissionBody({ [SUBMISSION_LABELS.description]: `\`\`\`text\n${description}\n\`\`\`` }),
  );
  assert.equal(fenced.description, description);
  assert.equal(
    parseSubmissionIssue(submissionBody()).description,
    'Tiny Notes 是一个本地优先的便签工具，帮你把零散想法收成一张张清楚的小卡片。',
  );
});

test('recognises a multi-select dropdown in comma or list form', () => {
  assert.deepEqual(parseListAnswer('开发者工具, 其他'), ['开发者工具', '其他']);
  assert.deepEqual(parseListAnswer('- 开发者工具\n- `其他`'), ['开发者工具', '其他']);
  assert.deepEqual(parseListAnswer('_No response_'), []);
  const parsed = parseSubmissionIssue(
    submissionBody({ [SUBMISSION_LABELS.tags]: 'AI 与机器学习, 硬件与机器人' }),
  );
  assert.deepEqual(parsed.tags, ['AI 与机器学习', '硬件与机器人']);
});

test('unchecked and missing confirmation boxes are observable', () => {
  const unchecked = '- [ ] 我是该项目的作者，或已获得作者的明确授权来提交。\n- [X] 我同意社区仅为展示本条信息而发布上述内容；这不转让任何项目权利。';
  const parsed = parseSubmissionIssue(
    submissionBody({ [SUBMISSION_LABELS.confirmation]: unchecked }),
  );
  assert.equal(parsed.confirmations[0].checked, false);
  assert.equal(parsed.confirmations[1].checked, true);

  const none = parseCheckboxes('');
  assert.deepEqual(none, []);
});

test('parses a listing change request and distinguishes request types', () => {
  const body = changeBody();
  assert.equal(detectIssueKind(body), 'change');
  const parsed = parseChangeIssue(body);
  assert.equal(parsed.requestType, CHANGE_REQUEST_TYPES.removal);
  assert.equal(parsed.repoUrl, 'https://github.com/alice/tiny-notes');
  assert.equal(parsed.details, '');
  assert.equal(parsed.confirmations.every((box) => box.checked), true);
});

test('does not classify an unrelated issue as a board form', () => {
  const body = '### 问题描述\n\n页面打不开。\n\n### 复现步骤\n\n1. 打开页面';
  assert.equal(detectIssueKind(body), 'unknown');
  assert.deepEqual(parseSections(body), {});
});

test('the issue templates and config share the same labels and tag options', () => {
  const config = loadConfig(ROOT);
  const submission = readFileSync(
    path.join(ROOT, '.github/ISSUE_TEMPLATE/project-submission.yml'),
    'utf8',
  );
  for (const label of Object.values(SUBMISSION_LABELS)) {
    assert.match(submission, new RegExp(`^\\s*label: ${label.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*$`, 'm'), `label present: ${label}`);
  }
  for (const tag of config.tags) {
    assert.match(submission, new RegExp(`^\\s+- ${tag.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*$`, 'm'), `tag option present: ${tag}`);
  }

  const change = readFileSync(
    path.join(ROOT, '.github/ISSUE_TEMPLATE/listing-change.yml'),
    'utf8',
  );
  assert.match(change, /^\s+label: 申请类型\s*$/m);
  assert.match(change, /^\s+- 下架收录条目\s*$/m);
  assert.match(change, /^\s+- 其他权利问题\s*$/m);
});
