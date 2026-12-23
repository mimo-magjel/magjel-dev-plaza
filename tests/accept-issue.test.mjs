/**
 * End-to-end tests for scripts/accept-issue.mjs.
 *
 * A fake GitHub REST API runs on localhost; a throwaway copy of the repo has
 * a real (local) git remote. This exercises the same code paths as the
 * GitHub Actions workflow: parse issue -> validate -> write record -> build ->
 * commit -> push -> comment -> label -> close.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { execFile, execFileSync } from 'node:child_process';
import { promisify } from 'node:util';
import {
  cpSync,
  existsSync,
  readdirSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { fileURLToPath } from 'node:url';

import { changeBody, submissionBody } from './fixtures.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const execFileAsync = promisify(execFile);
const REPO = 'community/board';
const ISSUE_URL = 'https://github.com/community/board/issues/1';

function git(cwd, args, options = {}) {
  return execFileSync('git', args, {
    cwd,
    encoding: 'utf8',
    env: { ...process.env, GIT_TERMINAL_PROMPT: '0', ...(options.env || {}) },
    ...options,
  }).trim();
}

function makeWorkspace(t) {
  const base = mkdtempSync(path.join(os.tmpdir(), 'innovation-board-e2e-'));
  const dir = path.join(base, 'repo');
  const bare = path.join(base, 'remote.git');
  cpSync(ROOT, dir, {
    recursive: true,
    filter: (source) => {
      const parts = path.relative(ROOT, source).split(path.sep);
      return !parts.includes('.git') && !parts.includes('node_modules');
    },
  });

  // Every e2e test starts from an empty registry. The real repository may
  // already contain listings; assertions like “1 project” must not depend on it.
  const projectsDir = path.join(dir, 'projects');
  for (const name of readdirSync(projectsDir)) {
    if (name.endsWith('.json')) rmSync(path.join(projectsDir, name), { force: true });
  }
  execFileSync(process.execPath, [path.join(dir, 'scripts', 'build-board.mjs')], {
    cwd: dir,
    encoding: 'utf8',
  });

  mkdirSync(bare);
  git(bare, ['init', '--bare', '--initial-branch=main']);
  git(dir, ['init', '-b', 'main']);
  git(dir, ['config', 'user.name', 'Test User']);
  git(dir, ['config', 'user.email', 'test@example.com']);
  git(dir, ['config', 'commit.gpgsign', 'false']);
  git(dir, ['add', '-A']);
  git(dir, ['commit', '-m', 'initial commit']);
  git(dir, ['remote', 'add', 'origin', bare]);
  git(dir, ['push', '-u', 'origin', 'main']);
  t.after(() => rmSync(base, { recursive: true, force: true }));
  return { base, dir, bare };
}

function json(res, status, data) {
  res.writeHead(status, { 'content-type': 'application/json' });
  res.end(data === undefined ? '' : JSON.stringify(data));
}

function readRequestBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    req.on('data', (chunk) => chunks.push(chunk));
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
    req.on('error', reject);
  });
}

function makeIssue(number, body, user = 'alice') {
  return {
    number,
    title: '[test issue]',
    body,
    state: 'open',
    state_reason: null,
    labels: [],
    user: { login: user, type: 'User' },
    html_url: `https://github.com/${REPO}/issues/${number}`,
    created_at: '2026-12-01T00:00:00Z',
  };
}

async function fakeGitHub(t, overrides = {}) {
  const state = {
    issues: new Map(),
    comments: new Map(),
    labels: new Map(),
    repos: new Map(),
    users: new Map(),
    orgMembers: new Set(),
    pages: null,
    dispatches: [],
    calls: [],
    nextCommentId: 1,
    ...overrides,
  };

  state.issues.set(1, makeIssue(1, submissionBody()));
  state.repos.set('alice/tiny-notes', {
    id: 101,
    name: 'tiny-notes',
    full_name: 'alice/tiny-notes',
    private: false,
    disabled: false,
    fork: false,
    size: 42,
    owner: { login: 'alice', type: 'User' },
    html_url: 'https://github.com/alice/tiny-notes',
    default_branch: 'main',
  });
  state.users.set('alice', { login: 'alice', type: 'User' });
  state.labels.set('submission', {
    name: 'submission',
    color: '1d76db',
    description: 'test',
  });

  const server = http.createServer(async (req, res) => {
    try {
      const url = new URL(req.url, 'http://localhost');
      const pathname = url.pathname;
      const method = req.method;
      state.calls.push(`${method} ${pathname}`);

      let match;

      match = pathname.match(/^\/repos\/([^/]+)\/([^/]+)\/issues\/(\d+)$/);
      if (match && match[1] === 'community' && match[2] === 'board') {
        const issue = state.issues.get(Number(match[3]));
        if (!issue) return json(res, 404, { message: 'Not Found' });
        if (method === 'GET') return json(res, 200, issue);
        if (method === 'PATCH') {
          const body = JSON.parse((await readRequestBody(req)) || '{}');
          if (body.state) issue.state = body.state;
          if (body.state_reason) issue.state_reason = body.state_reason;
          return json(res, 200, issue);
        }
      }

      match = pathname.match(/^\/repos\/([^/]+)\/([^/]+)\/issues\/(\d+)\/comments$/);
      if (match && match[1] === 'community' && match[2] === 'board') {
        const issueNumber = Number(match[3]);
        if (!state.comments.has(issueNumber)) state.comments.set(issueNumber, []);
        const comments = state.comments.get(issueNumber);
        if (method === 'GET') return json(res, 200, comments);
        if (method === 'POST') {
          const body = JSON.parse((await readRequestBody(req)) || '{}');
          const comment = {
            id: state.nextCommentId++,
            body: body.body,
            user: { login: 'github-actions[bot]', type: 'Bot' },
          };
          comments.push(comment);
          return json(res, 201, comment);
        }
      }

      match = pathname.match(/^\/repos\/([^/]+)\/([^/]+)\/issues\/comments\/(\d+)$/);
      if (match && match[1] === 'community' && match[2] === 'board' && method === 'PATCH') {
        const id = Number(match[3]);
        const body = JSON.parse((await readRequestBody(req)) || '{}');
        for (const comments of state.comments.values()) {
          const comment = comments.find((item) => item.id === id);
          if (comment) {
            comment.body = body.body;
            return json(res, 200, comment);
          }
        }
        return json(res, 404, { message: 'Not Found' });
      }

      match = pathname.match(/^\/repos\/([^/]+)\/([^/]+)\/issues\/(\d+)\/labels$/);
      if (match && match[1] === 'community' && match[2] === 'board' && method === 'POST') {
        const issue = state.issues.get(Number(match[3]));
        if (!issue) return json(res, 404, { message: 'Not Found' });
        const body = JSON.parse((await readRequestBody(req)) || '{}');
        for (const name of body.labels || []) {
          if (!issue.labels.some((label) => label.name === name)) issue.labels.push({ name });
        }
        return json(res, 200, issue.labels);
      }

      match = pathname.match(/^\/repos\/([^/]+)\/([^/]+)\/issues\/(\d+)\/labels\/(.+)$/);
      if (match && match[1] === 'community' && match[2] === 'board' && method === 'DELETE') {
        const issue = state.issues.get(Number(match[3]));
        const name = decodeURIComponent(match[4]);
        if (!issue) return json(res, 404, { message: 'Not Found' });
        const before = issue.labels.length;
        issue.labels = issue.labels.filter((label) => label.name !== name);
        if (issue.labels.length === before) return json(res, 404, { message: 'Label does not exist' });
        return json(res, 200, issue.labels);
      }

      match = pathname.match(/^\/repos\/([^/]+)\/([^/]+)\/labels\/(.+)$/);
      if (match && match[1] === 'community' && match[2] === 'board' && method === 'GET') {
        const name = decodeURIComponent(match[3]);
        const label = state.labels.get(name);
        return label ? json(res, 200, label) : json(res, 404, { message: 'Not Found' });
      }

      match = pathname.match(/^\/repos\/([^/]+)\/([^/]+)\/labels$/);
      if (match && match[1] === 'community' && match[2] === 'board' && method === 'POST') {
        const body = JSON.parse((await readRequestBody(req)) || '{}');
        if (state.labels.has(body.name)) return json(res, 422, { message: 'already_exists' });
        state.labels.set(body.name, body);
        return json(res, 201, body);
      }

      match = pathname.match(/^\/repos\/([^/]+)\/([^/]+)\/pages$/);
      if (match && match[1] === 'community' && match[2] === 'board') {
        return state.pages ? json(res, 200, state.pages) : json(res, 404, { message: 'Not Found' });
      }

      match = pathname.match(/^\/repos\/([^/]+)\/([^/]+)\/actions\/workflows\/([^/]+)\/dispatches$/);
      if (match && match[1] === 'community' && match[2] === 'board' && method === 'POST') {
        const body = JSON.parse((await readRequestBody(req)) || '{}');
        state.dispatches.push({ workflow: decodeURIComponent(match[3]), ref: body.ref });
        return json(res, 204);
      }

      match = pathname.match(/^\/repos\/([^/]+)\/([^/]+)$/);
      if (match && method === 'GET') {
        const key = `${match[1]}/${match[2]}`.toLowerCase();
        const repo = [...state.repos.entries()].find(([name]) => name.toLowerCase() === key);
        return repo ? json(res, 200, repo[1]) : json(res, 404, { message: 'Not Found' });
      }

      match = pathname.match(/^\/users\/([^/]+)$/);
      if (match && method === 'GET') {
        const user = state.users.get(decodeURIComponent(match[1]));
        return user ? json(res, 200, user) : json(res, 404, { message: 'Not Found' });
      }

      match = pathname.match(/^\/orgs\/([^/]+)\/public_members\/([^/]+)$/);
      if (match && method === 'GET') {
        return state.orgMembers.has(`${match[1]}/${match[2]}`)
          ? json(res, 204)
          : json(res, 404, { message: 'Not Found' });
      }

      return json(res, 404, { message: 'Not Found', route: `${method} ${pathname}` });
    } catch (error) {
      console.error(error);
      json(res, 500, { message: String(error.stack || error) });
    }
  });

  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const url = `http://127.0.0.1:${server.address().port}`;
  t.after(
    () =>
      new Promise((resolve) => {
        server.close(() => resolve());
        server.closeAllConnections?.();
      }),
  );

  return { state, url };
}

async function runAccept(workspace, fake, { issue = 1, action = 'opened', label = '' } = {}) {
  try {
    return await execFileAsync(process.execPath, [path.join(workspace.dir, 'scripts', 'accept-issue.mjs')], {
      cwd: workspace.dir,
      encoding: 'utf8',
      maxBuffer: 10 * 1024 * 1024,
      env: {
        ...process.env,
        GITHUB_TOKEN: 'test-token',
        GITHUB_REPOSITORY: REPO,
        GITHUB_API_URL: fake.url,
        ISSUE_NUMBER: String(issue),
        TRIGGER_ACTION: action,
        TRIGGER_LABEL: label,
        PUSH_BRANCH: 'main',
        BOARD_ROOT: workspace.dir,
      },
    });
  } catch (error) {
    console.error('accept-issue stdout:\n', error.stdout);
    console.error('accept-issue stderr:\n', error.stderr);
    throw error;
  }
}

test('accepts a valid submission: writes project, builds board, commits/pushes, comments, labels and closes', async (t) => {
  const workspace = makeWorkspace(t);
  const fake = await fakeGitHub(t);
  fake.state.pages = { html_url: 'https://mimo-magjel.github.io/magjel-dev-plaza/' };
  // GitHub's API can still report size 0 for a freshly pushed repo; never reject on it.
  fake.state.repos.get('alice/tiny-notes').size = 0;

  const result = await runAccept(workspace, fake);
  assert.match(result.stdout, /已处理 alice\/tiny-notes/);

  const recordPath = path.join(workspace.dir, 'projects', 'alice--tiny-notes.json');
  assert.equal(existsSync(recordPath), true);
  const record = JSON.parse(readFileSync(recordPath, 'utf8'));
  assert.equal(record.repo, 'alice/tiny-notes');
  assert.equal(record.name, 'Tiny Notes');
  assert.equal(record.author, 'alice');
  assert.equal(record.submitted_by, 'alice');
  assert.equal(record.issue, ISSUE_URL);
  assert.deepEqual(record.tags, ['开发者工具']);
  assert.match(record.added_at, /^\d{4}-\d{2}-\d{2}$/);
  assert.equal('updated_at' in record, false);

  const readme = readFileSync(path.join(workspace.dir, 'README.md'), 'utf8');
  assert.match(readme, /Tiny Notes/);
  assert.match(readme, /共 \*\*1\*\* 个项目/);
  const board = readFileSync(path.join(workspace.dir, 'BOARD.md'), 'utf8');
  assert.match(board, /Tiny Notes/);
  const data = JSON.parse(readFileSync(path.join(workspace.dir, 'site', 'data.json'), 'utf8'));
  assert.equal(data.projects.length, 1);
  assert.equal(data.projects[0].repo, 'alice/tiny-notes');

  const issue = fake.state.issues.get(1);
  assert.equal(issue.state, 'closed');
  assert.equal(issue.state_reason, 'completed');
  assert.ok(issue.labels.some((label) => label.name === 'published'));
  assert.ok(!issue.labels.some((label) => label.name === 'needs-info'));

  const comments = fake.state.comments.get(1);
  assert.equal(comments.length, 1);
  assert.match(comments[0].body, /已收录到/);
  assert.match(comments[0].body, /权利仍归作者所有/);
  assert.match(comments[0].body, /projects\/alice--tiny-notes\.json/);

  assert.match(git(workspace.dir, ['log', '-1', '--format=%s']), /add alice\/tiny-notes \(#1\)/);
  assert.equal(git(workspace.dir, ['status', '--porcelain']), '');
  assert.equal(
    git(workspace.bare, ['log', '-1', 'main', '--format=%s']),
    git(workspace.dir, ['log', '-1', '--format=%s']),
  );

  assert.deepEqual(fake.state.dispatches, [{ workflow: 'pages.yml', ref: 'main' }]);
});

test('invalid submission gets needs-info; editing it to valid retries and updates the same comment', async (t) => {
  const workspace = makeWorkspace(t);
  const fake = await fakeGitHub(t);
  fake.state.issues.set(
    1,
    makeIssue(1, submissionBody({ '项目名称': 'x' })),
  );

  const first = await runAccept(workspace, fake);
  assert.match(first.stdout, /needs-info/);
  assert.equal(existsSync(path.join(workspace.dir, 'projects', 'alice--tiny-notes.json')), false);
  let issue = fake.state.issues.get(1);
  assert.equal(issue.state, 'open');
  assert.ok(issue.labels.some((label) => label.name === 'needs-info'));
  assert.equal(fake.state.comments.get(1).length, 1);
  assert.match(fake.state.comments.get(1)[0].body, /还不能自动收录/);
  assert.match(fake.state.comments.get(1)[0].body, /项目名称/);
  assert.equal(git(workspace.dir, ['log', '--oneline']).split('\n').length, 1);

  issue.body = submissionBody();
  const second = await runAccept(workspace, fake, { action: 'edited' });
  assert.match(second.stdout, /已处理 alice\/tiny-notes/);
  issue = fake.state.issues.get(1);
  assert.equal(issue.state, 'closed');
  assert.ok(issue.labels.some((label) => label.name === 'published'));
  assert.ok(!issue.labels.some((label) => label.name === 'needs-info'));
  assert.equal(fake.state.comments.get(1).length, 1, 'the bot should update its earlier comment in place');
  assert.match(fake.state.comments.get(1)[0].body, /已收录到/);
  assert.equal(existsSync(path.join(workspace.dir, 'projects', 'alice--tiny-notes.json')), true);
});

test('a non-owner submission needs verification until a maintainer adds accepted', async (t) => {
  const workspace = makeWorkspace(t);
  const fake = await fakeGitHub(t);
  fake.state.issues.set(1, makeIssue(1, submissionBody(), 'mallory'));

  const first = await runAccept(workspace, fake);
  assert.match(first.stdout, /needs-verification/);
  let issue = fake.state.issues.get(1);
  assert.equal(issue.state, 'open');
  assert.ok(issue.labels.some((label) => label.name === 'needs-verification'));
  assert.ok(!issue.labels.some((label) => label.name === 'published'));
  assert.equal(existsSync(path.join(workspace.dir, 'projects', 'alice--tiny-notes.json')), false);
  assert.match(fake.state.comments.get(1)[0].body, /需要确认提交者身份/);

  issue.labels.push({ name: 'accepted' });
  const second = await runAccept(workspace, fake, { action: 'labeled', label: 'accepted' });
  assert.match(second.stdout, /已处理 alice\/tiny-notes/);
  issue = fake.state.issues.get(1);
  assert.equal(issue.state, 'closed');
  assert.ok(issue.labels.some((label) => label.name === 'published'));
  assert.ok(!issue.labels.some((label) => label.name === 'needs-verification'));
  assert.equal(existsSync(path.join(workspace.dir, 'projects', 'alice--tiny-notes.json')), true);
  assert.equal(fake.state.comments.get(1).length, 1);
});

test('an author removal request deletes the entry, rebuilds, commits and closes the issue', async (t) => {
  const workspace = makeWorkspace(t);
  const fake = await fakeGitHub(t);

  await runAccept(workspace, fake);
  assert.equal(existsSync(path.join(workspace.dir, 'projects', 'alice--tiny-notes.json')), true);

  fake.state.issues.set(2, makeIssue(2, changeBody(), 'alice'));
  const result = await runAccept(workspace, fake, { issue: 2 });
  assert.match(result.stdout, /已下架 alice\/tiny-notes/);

  assert.equal(existsSync(path.join(workspace.dir, 'projects', 'alice--tiny-notes.json')), false);
  assert.doesNotMatch(readFileSync(path.join(workspace.dir, 'README.md'), 'utf8'), /Tiny Notes/);
  assert.doesNotMatch(readFileSync(path.join(workspace.dir, 'BOARD.md'), 'utf8'), /Tiny Notes/);
  const data = JSON.parse(readFileSync(path.join(workspace.dir, 'site', 'data.json'), 'utf8'));
  assert.equal(data.projects.length, 0);

  const issue = fake.state.issues.get(2);
  assert.equal(issue.state, 'closed');
  assert.equal(issue.state_reason, 'completed');
  assert.match(fake.state.comments.get(2)[0].body, /已按你的申请下架/);
  assert.match(git(workspace.dir, ['log', '-1', '--format=%s']), /remove alice\/tiny-notes \(#2\)/);
  assert.equal(git(workspace.dir, ['status', '--porcelain']), '');
});

test('a stranger cannot auto-remove someone else’s listing', async (t) => {
  const workspace = makeWorkspace(t);
  const fake = await fakeGitHub(t);
  await runAccept(workspace, fake);

  fake.state.issues.set(2, makeIssue(2, changeBody(), 'mallory'));
  await runAccept(workspace, fake, { issue: 2 });

  assert.equal(existsSync(path.join(workspace.dir, 'projects', 'alice--tiny-notes.json')), true);
  const issue = fake.state.issues.get(2);
  assert.equal(issue.state, 'open');
  assert.ok(issue.labels.some((label) => label.name === 'needs-verification'));
  assert.match(fake.state.comments.get(2)[0].body, /需要确认提交者身份/);
});

test('other rights requests are recorded for maintainers and left open', async (t) => {
  const workspace = makeWorkspace(t);
  const fake = await fakeGitHub(t);
  fake.state.issues.set(
    2,
    makeIssue(2, changeBody({ '申请类型': '其他权利问题' }), 'someone'),
  );

  await runAccept(workspace, fake, { issue: 2 });
  const issue = fake.state.issues.get(2);
  assert.equal(issue.state, 'open');
  assert.ok(issue.labels.some((label) => label.name === 'rights-request'));
  assert.match(fake.state.comments.get(2)[0].body, /权利相关请求/);
});

test('an unrelated issue is ignored without API side effects', async (t) => {
  const workspace = makeWorkspace(t);
  const fake = await fakeGitHub(t);
  fake.state.issues.set(3, makeIssue(3, '### 问题描述\n\n只是一个普通问题。', 'alice'));

  await runAccept(workspace, fake, { issue: 3 });
  const issue = fake.state.issues.get(3);
  assert.equal(issue.state, 'open');
  assert.equal(issue.labels.length, 0);
  assert.equal(fake.state.comments.get(3), undefined);
  assert.equal(fake.state.calls.some((call) => call.includes('/labels')), false);
});
