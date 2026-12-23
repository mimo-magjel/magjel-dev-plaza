#!/usr/bin/env node
/**
 * Processes one GitHub issue: a project submission or a listing change
 * request. It only ever treats the issue body as data.
 *
 * Required env: GITHUB_TOKEN, GITHUB_REPOSITORY, ISSUE_NUMBER
 * Optional env: TRIGGER_ACTION, TRIGGER_LABEL, PUSH_BRANCH, BOARD_ROOT
 */
import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync, unlinkSync, writeFileSync } from 'node:fs';
import path from 'node:path';

import { boardLinks, loadConfig, ROOT, todayUtc } from './lib/config.mjs';
import {
  CHANGE_REQUEST_TYPES,
  detectIssueKind,
  parseChangeIssue,
  parseSubmissionIssue,
} from './lib/issue-form.mjs';
import { createGitHubClient } from './lib/github.mjs';
import { ALL_LABELS, LABELS } from './lib/labels.mjs';
import { loadRegistry } from './lib/registry.mjs';
import { escapeMarkdown } from './lib/board.mjs';
import {
  isValidLogin,
  normalizeLogin,
  parseGitHubRepoUrl,
  recordFileName,
  validateRecord,
  validateSubmissionFields,
} from './lib/validate-core.mjs';

const BOT_MARKER = '<!-- innovation-board-bot -->';
const GIT_BOT_NAME = 'github-actions[bot]';
const GIT_BOT_EMAIL = '41898282+github-actions[bot]@users.noreply.github.com';

const env = process.env;
const root = path.resolve(env.BOARD_ROOT || ROOT);

let gh = null;
let issue = null;
let issueNumber = 0;
let config = null;
let links = null;
let action = 'opened';
let triggerLabel = '';
let issueCommentPosted = false;

const log = (...args) => console.log(...args);

function labelNames() {
  const raw = (issue && issue.labels) || [];
  return new Set(raw.map((label) => (typeof label === 'string' ? label : label.name)));
}

function hasAcceptedLabel() {
  return labelNames().has(LABELS.accepted.name);
}

async function upsertBotComment(body) {
  const comments = await gh.listComments(issueNumber);
  const mine = comments.find(
    (comment) =>
      comment &&
      typeof comment.body === 'string' &&
      comment.body.includes(BOT_MARKER) &&
      comment.user &&
      (comment.user.type === 'Bot' || String(comment.user.login || '').endsWith('[bot]')),
  );
  if (mine) return gh.updateComment(mine.id, body);
  return gh.createComment(issueNumber, body);
}

async function postBotComment(body) {
  await upsertBotComment(body);
  issueCommentPosted = true;
}

async function addLabels(names) {
  await gh.addLabels(issueNumber, names);
}

async function removeLabels(names) {
  for (const name of names) await gh.removeLabel(issueNumber, name);
}

async function markPublished() {
  await addLabels([LABELS.published.name]);
  await removeLabels([LABELS.needsInfo.name, LABELS.needsVerification.name]);
}

function runGit(args) {
  return execFileSync('git', args, {
    cwd: root,
    encoding: 'utf8',
    env: { ...process.env, GIT_TERMINAL_PROMPT: '0' },
    stdio: ['ignore', 'pipe', 'pipe'],
  }).trim();
}

function commitAndPush(message, branch) {
  runGit(['add', '--', 'projects', 'README.md', 'BOARD.md', 'site/data.json']);
  const diff = spawnSync('git', ['diff', '--cached', '--quiet'], { cwd: root });
  if (diff.status === 0) return { changed: false };
  if (diff.status !== 1) {
    throw new Error(`无法检查 git 暂存区（exit ${diff.status}）。`);
  }

  runGit([
    '-c',
    `user.name=${GIT_BOT_NAME}`,
    '-c',
    `user.email=${GIT_BOT_EMAIL}`,
    'commit',
    '-m',
    message,
  ]);
  runGit(['push', 'origin', `HEAD:${branch}`]);
  return { changed: true };
}

function runBuild() {
  execFileSync(process.execPath, [path.join(root, 'scripts', 'build-board.mjs')], {
    cwd: root,
    env: { ...process.env, BOARD_ROOT: root },
    stdio: 'inherit',
  });
}

async function maybeDispatchPages(branch) {
  try {
    const pages = await gh.getPages();
    if (!pages) {
      log('ℹ️ GitHub Pages 未启用（或没有读取权限），跳过站点部署触发。');
      return;
    }
    await gh.dispatchWorkflow('pages.yml', branch);
    log('🚀 已触发 pages.yml，稍后自动部署公告板站点。');
  } catch (error) {
    console.warn(`⚠️ 触发 Pages 部署失败（不影响已完成的收录）：${error.message}`);
  }
}

// ---------------------------------------------------------------------------
// Replies
// ---------------------------------------------------------------------------

function invalidSubmissionComment(errors) {
  return [
    BOT_MARKER,
    '### ⚠️ 还不能自动收录',
    '',
    '感谢投稿！请修正下面的问题，然后**直接编辑这个 issue 并保存**，机器人会自动再检查一次：',
    '',
    ...errors.map((error) => `- ${error}`),
    '',
    '> 提示：不要删除表单的字段标题；修改保存后无需另开 issue。',
    '',
  ].join('\n');
}

function verificationComment(repoFullName) {
  return [
    BOT_MARKER,
    '### 👀 需要确认提交者身份',
    '',
    '表单和仓库检查已通过，但暂时无法自动确认提交 issue 的账号是该仓库的所有者，或该仓库所属组织的公开成员。',
    '',
    '- **给作者**：请让仓库所有者账号重新提交一次，或联系维护者人工核验身份。',
    '- **给维护者**：确认作者身份后，在本 issue 添加 `accepted` 标签，机器人会自动继续收录。',
    '',
    `仓库：https://github.com/${repoFullName}`,
    '',
  ].join('\n');
}

function successComment(record, { updated, unchanged }) {
  const heading = unchanged
    ? '✅ 这个条目已经在公告板上'
    : updated
      ? '✅ 已更新公告板条目'
      : `✅ 已收录到「${escapeMarkdown(config.name)}」`;

  const intro = unchanged
    ? `《${escapeMarkdown(record.name)}》已经在公告板上，这次提交的信息没有变化。`
    : `《${escapeMarkdown(record.name)}》的条目已经生成：`;

  return [
    BOT_MARKER,
    `### ${heading}`,
    '',
    intro,
    '',
    `- 公告板：${links.board}`,
    `- 你的仓库：https://github.com/${record.repo}`,
    `- 条目文件：\`projects/${recordFileName(record.repo)}\``,
    '',
    '**没有复制你的项目代码，也没有改变你的许可证——项目与全部权利仍归作者所有。** 这次提交只是授权社区展示这条信息。',
    '',
    `之后想更新信息，再次提交同一仓库即可；想下架或更正，请使用[这个表单](${links.change})。`,
    '',
  ].join('\n');
}

function otherRightsComment() {
  return [
    BOT_MARKER,
    '### ✉️ 已收到你的权利相关请求',
    '',
    '维护者会尽快查看，并在本 issue 里回复。如果涉及权属争议，我们会先把相关条目下架，再核实情况。',
    '',
  ].join('\n');
}

function removalSuccessComment(record) {
  return [
    BOT_MARKER,
    '### ✅ 已按你的申请下架',
    '',
    `\`${record.repo}\` 已从公告板当前版本中移除，展示许可相应终止。`,
    '',
    '已经公开的 Git 提交历史、其他仓库的 fork/归档或第三方缓存中，可能仍留有旧记录。感谢你让这里保持干净。',
    '',
  ].join('\n');
}

function notListedComment() {
  return [
    BOT_MARKER,
    '### ℹ️ 这个仓库目前没有被收录',
    '',
    '公告板里没有找到这个仓库，可能已经下架，或从未收录。无需进一步操作。',
    '',
  ].join('\n');
}

// ---------------------------------------------------------------------------
// Submission
// ---------------------------------------------------------------------------

function sameProjectContent(project, record) {
  const keys = ['repo', 'name', 'tagline', 'description', 'author', 'tags', 'license', 'homepage'];
  return keys.every((key) => {
    if (key === 'repo') return project.repo.toLowerCase() === record.repo.toLowerCase();
    if (key === 'tags') return JSON.stringify(project.tags) === JSON.stringify(record.tags);
    return (project[key] ?? '') === (record[key] ?? '');
  });
}

async function respondNeedsInfo(errors) {
  await postBotComment(invalidSubmissionComment(errors));
  await addLabels([LABELS.needsInfo.name]);
  await removeLabels([LABELS.needsVerification.name]);
  log(`⚠️ 已在 issue 中说明需要修正的 ${errors.length} 个问题（needs-info）。`);
}

async function respondNeedsVerification(repoFullName) {
  await postBotComment(verificationComment(repoFullName));
  await addLabels([LABELS.needsVerification.name]);
  await removeLabels([LABELS.needsInfo.name]);
  log('👀 已留言并标记 needs-verification，等待维护者核验身份。');
}

async function finishSubmission(record, meta) {
  await postBotComment(successComment(record, meta));
  await markPublished();
  await gh.closeIssue(issueNumber, 'completed');
  log(`✅ 已处理 ${record.repo}（${meta.unchanged ? '无变化' : meta.updated ? '更新' : '新增'}）。`);
}

async function handleSubmission() {
  const fields = parseSubmissionIssue(issue.body ?? '');
  const validation = validateSubmissionFields(fields, config);
  const errors = [...validation.errors];
  let project = validation.project;

  const parsedRepo = parseGitHubRepoUrl(fields.repoUrl);
  let repo = null;
  if (parsedRepo.ok) {
    repo = await gh.getRepo(parsedRepo.fullName);
    if (!repo) {
      errors.push('无法读取该仓库：请确认仓库是公开的，并且链接指向仓库首页。');
    } else {
      if (repo.private) errors.push('该仓库是私密的；公告板只收录公开仓库。');
      if (repo.disabled) errors.push('该仓库已被 GitHub 禁用，无法收录。');
      if (repo.size === 0) errors.push('这个仓库看起来是空的，请先放入项目代码或说明。');
    }
  }

  const author = normalizeLogin(fields.author);
  if (isValidLogin(author)) {
    const authorUser = await gh.getUser(author);
    if (!authorUser) {
      errors.push(`作者 GitHub 账号 @${author} 不存在，请检查拼写。`);
    }
  }

  if (errors.length > 0 || !project || !repo) {
    await respondNeedsInfo(errors.length > 0 ? errors : ['投稿信息未能通过校验。']);
    return;
  }

  const submitter = issue.user?.login || '';
  const ownerLogin = repo.owner?.login || '';
  let verified = false;
  if (submitter && ownerLogin && submitter.toLowerCase() === ownerLogin.toLowerCase()) {
    verified = true;
  } else if (
    submitter &&
    repo.owner?.type === 'Organization' &&
    (await gh.isPublicOrgMember(ownerLogin, submitter))
  ) {
    verified = true;
  } else if (hasAcceptedLabel()) {
    verified = true; // a maintainer explicitly verified and added `accepted`
  }

  if (!verified) {
    await respondNeedsVerification(repo.full_name || parsedRepo.fullName);
    return;
  }

  // Trust the canonical casing returned by GitHub for the persisted record.
  project = { ...project, repo: repo.full_name || parsedRepo.fullName };

  const registry = loadRegistry(root, config);
  if (registry.errors.length > 0) {
    throw new Error(`现有 projects/ 校验失败：\n${registry.errors.join('\n')}`);
  }

  const existing = registry.records.find(
    (record) => record.repo.toLowerCase() === project.repo.toLowerCase(),
  );

  if (existing && sameProjectContent(project, existing)) {
    await finishSubmission(existing, { updated: true, unchanged: true });
    return;
  }

  const today = todayUtc();
  const issueUrl =
    typeof issue.html_url === 'string' && issue.html_url
      ? issue.html_url
      : `https://github.com/${env.GITHUB_REPOSITORY}/issues/${issueNumber}`;
  const submitterLogin = issue.user?.login ?? '';
  if (!isValidLogin(normalizeLogin(submitterLogin))) {
    throw new Error('GitHub issue 上没有可用的提交者用户名。');
  }

  const record = {
    repo: project.repo,
    name: project.name,
    tagline: project.tagline,
    description: project.description,
    author: project.author,
    tags: project.tags,
    license: project.license,
    ...(project.homepage ? { homepage: project.homepage } : {}),
    added_at: existing ? existing.added_at : today,
    ...(existing ? { updated_at: today } : {}),
    issue: issueUrl,
    submitted_by: submitterLogin,
  };

  const check = validateRecord(record, config);
  if (check.errors.length > 0) {
    throw new Error(`生成的条目未通过校验：${check.errors.join('；')}`);
  }

  const file = path.join(root, 'projects', recordFileName(record.repo));
  writeFileSync(file, `${JSON.stringify(record, null, 2)}\n`, 'utf8');
  runBuild();

  const branch = env.PUSH_BRANCH || config.defaultBranch;
  const { changed } = commitAndPush(
    `feat(board): ${existing ? 'update' : 'add'} ${record.repo} (#${issueNumber})`,
    branch,
  );
  if (!changed) log('ℹ️ git 中没有需要提交的变化。');

  await finishSubmission(record, { updated: Boolean(existing), unchanged: false });
  if (changed) await maybeDispatchPages(branch);
}

// ---------------------------------------------------------------------------
// Listing change (removal / other rights request)
// ---------------------------------------------------------------------------

async function canManageRecord(record) {
  const submitter = issue.user?.login || '';
  if (!submitter) return false;
  const normalized = submitter.toLowerCase();

  if (
    [record.author, record.submitted_by].some(
      (login) => typeof login === 'string' && login.toLowerCase() === normalized,
    )
  ) {
    return true;
  }

  const repo = await gh.getRepo(record.repo);
  if (!repo) return false;
  if ((repo.owner?.login || '').toLowerCase() === normalized) return true;
  if (
    repo.owner?.type === 'Organization' &&
    (await gh.isPublicOrgMember(repo.owner.login, submitter))
  ) {
    return true;
  }
  return false;
}

async function handleChange() {
  const fields = parseChangeIssue(issue.body ?? '');
  const errors = [];
  const parsedRepo = parseGitHubRepoUrl(fields.repoUrl);
  if (!parsedRepo.ok) errors.push(parsedRepo.error);

  const confirmations = Array.isArray(fields.confirmations) ? fields.confirmations : [];
  if (!(confirmations.length >= 1 && confirmations.every((box) => box.checked === true))) {
    errors.push('请勾选「身份确认」。');
  }

  const validTypes = Object.values(CHANGE_REQUEST_TYPES);
  if (!validTypes.includes(fields.requestType)) {
    errors.push('请选择「申请类型」：下架收录条目，或其他权利问题。');
  }

  if (errors.length > 0) {
    await respondNeedsInfo(errors);
    return;
  }

  if (fields.requestType === CHANGE_REQUEST_TYPES.other) {
    await postBotComment(otherRightsComment());
    await addLabels([LABELS.rightsRequest.name]);
    await removeLabels([LABELS.needsInfo.name]);
    log('✉️ 已记录权利相关请求，等待维护者处理。');
    return;
  }

  const registry = loadRegistry(root, config);
  if (registry.errors.length > 0) {
    throw new Error(`现有 projects/ 校验失败：\n${registry.errors.join('\n')}`);
  }

  const record = registry.records.find(
    (item) => item.repo.toLowerCase() === parsedRepo.fullName.toLowerCase(),
  );

  if (!record) {
    await postBotComment(notListedComment());
    await removeLabels([LABELS.published.name, LABELS.needsInfo.name]);
    await gh.closeIssue(issueNumber, 'not_planned');
    log('ℹ️ 下架申请指向的仓库没有被收录。');
    return;
  }

  const allowed = hasAcceptedLabel() || (await canManageRecord(record));
  if (!allowed) {
    await postBotComment(verificationComment(record.repo));
    await addLabels([LABELS.needsVerification.name]);
    await removeLabels([LABELS.needsInfo.name]);
    return;
  }

  const file = path.join(root, 'projects', recordFileName(record.repo));
  if (!existsSync(file)) {
    throw new Error(`条目文件不存在：${file}`);
  }
  unlinkSync(file);
  runBuild();

  const branch = env.PUSH_BRANCH || config.defaultBranch;
  const { changed } = commitAndPush(
    `chore(board): remove ${record.repo} (#${issueNumber})`,
    branch,
  );
  if (!changed) log('ℹ️ git 中没有需要提交的变化。');

  await postBotComment(removalSuccessComment(record));
  await removeLabels([LABELS.published.name, LABELS.needsInfo.name, LABELS.needsVerification.name]);
  await gh.closeIssue(issueNumber, 'completed');
  if (changed) await maybeDispatchPages(branch);
  log(`✅ 已下架 ${record.repo}。`);
}

// ---------------------------------------------------------------------------
// Entrypoint
// ---------------------------------------------------------------------------

async function run() {
  if (!env.GITHUB_TOKEN || !env.GITHUB_REPOSITORY) {
    throw new Error('缺少 GITHUB_TOKEN 或 GITHUB_REPOSITORY 环境变量。');
  }
  issueNumber = Number(env.ISSUE_NUMBER);
  if (!Number.isSafeInteger(issueNumber) || issueNumber <= 0) {
    throw new Error('缺少或无效的 ISSUE_NUMBER 环境变量。');
  }

  action = env.TRIGGER_ACTION || 'opened';
  triggerLabel = env.TRIGGER_LABEL || '';

  // Labels added by this bot (needs-info, published, ...) also emit `labeled`
  // events. Only a human adding `accepted` is a meaningful trigger there.
  if (action === 'labeled' && triggerLabel !== LABELS.accepted.name) {
    log(`ℹ️ 忽略标签事件：${triggerLabel || '(empty)'}`);
    return;
  }

  config = loadConfig(root);
  links = boardLinks(config);
  gh = createGitHubClient({
    token: env.GITHUB_TOKEN,
    repository: env.GITHUB_REPOSITORY,
  });

  issue = await gh.getIssue(issueNumber);
  if (issue.pull_request) {
    log('ℹ️ Pull request，不是 issue，跳过。');
    return;
  }

  // An author cannot trigger a retry by editing an already-closed issue.
  // `accepted` (manual override) is the only action allowed on closed issues.
  if (issue.state !== 'open' && action !== 'labeled') {
    log('ℹ️ issue 已关闭，跳过编辑事件。');
    return;
  }

  const kind = detectIssueKind(issue.body ?? '');
  if (kind === 'unknown') {
    log('ℹ️ 不是公告板表单，跳过。');
    return;
  }

  await gh.ensureLabels(ALL_LABELS);

  if (kind === 'submission') await handleSubmission();
  else await handleChange();
}

async function reportUnexpected(error) {
  console.error(error);
  if (!gh || !issueNumber || issueCommentPosted) return;
  try {
    await upsertBotComment(
      [
        BOT_MARKER,
        '### ⛔ 自动处理时遇到了一点问题',
        '',
        '这次投稿的自动处理没有完成。维护者可以从 Actions 运行日志查看原因。',
        '',
        '你可以稍后尝试直接编辑本 issue 保存以重试，或等待维护者手动处理。',
        '',
      ].join('\n'),
    );
    issueCommentPosted = true;
  } catch (commentError) {
    console.error('无法在 issue 中留下失败提示：', commentError);
  }
}

try {
  await run();
} catch (error) {
  await reportUnexpected(error);
  process.exitCode = 1;
}
