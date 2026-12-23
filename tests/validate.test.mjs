import test from 'node:test';
import assert from 'node:assert/strict';

import { loadConfig, validateConfig } from '../scripts/lib/config.mjs';
import {
  parseGitHubRepoUrl,
  recordFileName,
  validateRecord,
  validateSubmissionFields,
} from '../scripts/lib/validate-core.mjs';
import { parseSubmissionIssue } from '../scripts/lib/issue-form.mjs';
import { CONFIG, makeRecord, submissionBody } from './fixtures.mjs';

const config = CONFIG;

function fieldsFrom(overrides) {
  return parseSubmissionIssue(submissionBody(overrides));
}

test('the shipped config loads and is valid', () => {
  assert.deepEqual(validateConfig(loadConfig()), []);
});

test('a complete submission validates and produces clean record fields', () => {
  const { errors, project } = validateSubmissionFields(fieldsFrom(), config);
  assert.deepEqual(errors, []);
  assert.equal(project.repo, 'alice/tiny-notes');
  assert.equal(project.name, 'Tiny Notes');
  assert.equal(project.author, 'alice');
  assert.deepEqual(project.tags, ['开发者工具']);
  assert.equal(project.license, 'MIT');
  assert.equal('homepage' in project, false);
});

test('accepts a valid https homepage and up to three tags', () => {
  const fields = fieldsFrom({
    '标签': '开发者工具, 其他, 学习与教育',
    '主页或演示链接': 'https://example.com/demo',
  });
  const { errors, project } = validateSubmissionFields(fields, config);
  assert.deepEqual(errors, []);
  assert.equal(project.homepage, 'https://example.com/demo');
  assert.equal(project.tags.length, 3);
});

test('rejects bad lengths, unknown tags, too many tags and non-https homepages', () => {
  let result = validateSubmissionFields(fieldsFrom({ '项目名称': 'x' }), config);
  assert.ok(result.errors.some((error) => error.includes('项目名称')));

  result = validateSubmissionFields(fieldsFrom({ '标签': '不存在的标签' }), config);
  assert.ok(result.errors.some((error) => error.includes('标签不在可选列表中')));
  assert.equal(result.project, null);

  result = validateSubmissionFields(
    fieldsFrom({ '标签': '开发者工具, 其他, 科学计算, 学习与教育' }),
    config,
  );
  assert.ok(result.errors.some((error) => error.includes('最多选 3 个')));

  result = validateSubmissionFields(
    fieldsFrom({ '主页或演示链接': 'http://example.com' }),
    config,
  );
  assert.ok(result.errors.some((error) => error.includes('https://')));
});

test('rejects an unchecked declaration, a missing tag and a bad author', () => {
  const unchecked = '- [ ] 我是该项目的作者，或已获得作者的明确授权来提交。\n- [x] 我同意社区仅为展示本条信息而发布上述内容；这不转让任何项目权利。';
  let result = validateSubmissionFields(fieldsFrom({ '原创与展示授权': unchecked }), config);
  assert.ok(result.errors.some((error) => error.includes('全部两项')));

  result = validateSubmissionFields(fieldsFrom({ '标签': '' }), config);
  assert.ok(result.errors.some((error) => error.includes('至少选择 1 个标签')));

  result = validateSubmissionFields(fieldsFrom({ '作者 GitHub 账号': 'not a login!' }), config);
  assert.ok(result.errors.some((error) => error.includes('作者 GitHub 用户名')));
});

test('parseGitHubRepoUrl accepts normal forms and rejects look-alike links', () => {
  assert.deepEqual(parseGitHubRepoUrl('https://github.com/alice/tiny-notes'), {
    ok: true,
    owner: 'alice',
    repo: 'tiny-notes',
    fullName: 'alice/tiny-notes',
    url: 'https://github.com/alice/tiny-notes',
  });
  assert.equal(parseGitHubRepoUrl('github.com/alice/tiny-notes').ok, true);
  assert.equal(parseGitHubRepoUrl('https://www.github.com/alice/tiny-notes/').ok, true);
  assert.equal(parseGitHubRepoUrl('https://github.com/alice/tiny-notes.git').ok, true);
  assert.equal(parseGitHubRepoUrl('https://github.com/alice/tiny-notes/issues').ok, false);
  assert.equal(parseGitHubRepoUrl('https://github.com/alice').ok, false);
  assert.equal(parseGitHubRepoUrl('https://gitlab.com/alice/tiny-notes').ok, false);
  assert.equal(parseGitHubRepoUrl('https://github.com/alice/..').ok, false);
  assert.equal(parseGitHubRepoUrl('https://github.com.evil.example/alice/repo').ok, false);
  assert.equal(parseGitHubRepoUrl('javascript:alert(1)').ok, false);
  assert.equal(parseGitHubRepoUrl('').ok, false);
});

test('a valid record passes and stays normalized', () => {
  const record = makeRecord();
  const result = validateRecord(record, config);
  assert.deepEqual(result.errors, []);
  assert.deepEqual(result.record, record);
  assert.equal(recordFileName(record.repo), 'alice--tiny-notes.json');
  assert.equal(recordFileName('Alice/Tiny.Notes'), 'alice--tiny.notes.json');
});

test('records with extra keys, bad dates, bad issue URLs or bad tags are rejected', () => {
  let result = validateRecord({ ...makeRecord(), unexpected: true }, config);
  assert.ok(result.errors.some((error) => error.includes('未知字段')));

  result = validateRecord({ ...makeRecord(), added_at: '2026-13-40' }, config);
  assert.ok(result.errors.some((error) => error.includes('added_at')));

  result = validateRecord(
    { ...makeRecord(), added_at: '2026-12-02', updated_at: '2026-12-01' },
    config,
  );
  assert.ok(result.errors.some((error) => error.includes('不能早于')));

  result = validateRecord({ ...makeRecord(), issue: 'https://example.com/issues/1' }, config);
  assert.ok(result.errors.some((error) => error.includes('issue')));

  result = validateRecord({ ...makeRecord(), tags: ['不存在的标签'] }, config);
  assert.ok(result.errors.some((error) => error.includes('标签不在可选列表中')));

  result = validateRecord({ ...makeRecord(), repo: 'alice/tiny-notes/extra' }, config);
  assert.ok(result.errors.length > 0);
});

test('config validation catches obvious identity and tag mistakes', () => {
  const errors = validateConfig({
    ...config,
    owner: 'not an owner!',
    latestLimit: 0,
    tags: ['A', 'a'],
  });
  assert.ok(errors.some((error) => error.includes('owner')));
  assert.ok(errors.some((error) => error.includes('latestLimit')));
  assert.ok(errors.some((error) => error.includes('重复')));
});
