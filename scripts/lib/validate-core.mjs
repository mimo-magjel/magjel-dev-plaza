/**
 * Pure validation helpers. No filesystem or network access here, so these
 * functions are easy to unit-test and safe to reuse from workflows.
 */

export const OWNER_PATTERN = /^[A-Za-z0-9](?:[A-Za-z0-9-]{0,37}[A-Za-z0-9])?$/;
export const REPO_PATTERN = /^(?!\.{1,2}$)[A-Za-z0-9._-]{1,100}$/;

const CONTROL_CHARS = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g;
const INVISIBLE_CHARS = /[\u200B-\u200D\uFEFF]/g;

export const RECORD_KEYS = new Set([
  'repo',
  'name',
  'tagline',
  'description',
  'author',
  'tags',
  'license',
  'homepage',
  'added_at',
  'updated_at',
  'issue',
  'submitted_by',
]);

export function charLength(value) {
  return [...String(value ?? '')].length;
}

export function normalizeLogin(value) {
  return String(value ?? '').trim().replace(/^@+/, '').trim();
}

export function isValidLogin(value) {
  return OWNER_PATTERN.test(value);
}

export function cleanSingleLine(value) {
  return String(value ?? '')
    .replace(INVISIBLE_CHARS, '')
    .replace(CONTROL_CHARS, '')
    .replace(/\s+/g, ' ')
    .trim();
}

export function cleanMultiline(value) {
  return String(value ?? '')
    .replace(INVISIBLE_CHARS, '')
    .replace(/\r\n?/g, '\n')
    .replace(CONTROL_CHARS, '')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

export function isValidDate(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().startsWith(value);
}

export function isValidHttpsUrl(value, maxLength = 300) {
  if (typeof value !== 'string' || value.length === 0 || value.length > maxLength) return false;
  try {
    const url = new URL(value);
    return url.protocol === 'https:' && !url.username && !url.password;
  } catch {
    return false;
  }
}

/**
 * Accepts a GitHub repository URL (or "github.com/owner/repo") and returns a
 * canonical https://github.com/owner/repo URL. Rejects other hosts and links
 * that point inside a repository (issues, trees, files, ...).
 */
export function parseGitHubRepoUrl(input) {
  const fail = (error) => ({ ok: false, error });
  const raw = String(input ?? '').trim().replace(/^<|>$/g, '').trim();
  if (!raw) return fail('请填写项目仓库链接。');

  let url;
  try {
    url = new URL(raw.includes('://') ? raw : `https://${raw}`);
  } catch {
    return fail('项目仓库链接格式不正确，应形如 https://github.com/owner/repo。');
  }

  if (url.protocol !== 'https:' && url.protocol !== 'http:') {
    return fail('项目仓库链接必须以 https://github.com 开头。');
  }
  if (url.username || url.password) {
    return fail('项目仓库链接不能包含用户名或密码。');
  }

  const host = url.hostname.toLowerCase();
  if (host !== 'github.com' && host !== 'www.github.com') {
    return fail('项目仓库链接必须指向 github.com。');
  }

  let segments;
  try {
    segments = url.pathname.split('/').filter(Boolean).map(decodeURIComponent);
  } catch {
    return fail('项目仓库链接包含无法识别的字符。');
  }

  if (segments.length !== 2) {
    return fail('请填写仓库首页链接（形如 https://github.com/owner/repo），不要带 /issues、/tree 等路径。');
  }

  const owner = segments[0];
  let repo = segments[1];
  if (owner.length > 39 || !OWNER_PATTERN.test(owner)) {
    return fail('仓库链接中的 owner 不是合法的 GitHub 用户名或组织名。');
  }

  if (repo.toLowerCase().endsWith('.git')) repo = repo.slice(0, -4);
  if (!REPO_PATTERN.test(repo) || repo.toLowerCase().endsWith('.git')) {
    return fail('仓库链接中的仓库名不合法。');
  }

  return {
    ok: true,
    owner,
    repo,
    fullName: `${owner}/${repo}`,
    url: `https://github.com/${owner}/${repo}`,
  };
}

export function normalizeTags(rawTags, config, errors) {
  const raw = Array.isArray(rawTags) ? rawTags : rawTags ? [rawTags] : [];
  const allowed = new Map(config.tags.map((tag) => [tag.toLowerCase(), tag]));
  const tags = [];
  const unknown = [];

  for (const value of raw) {
    const tag = cleanSingleLine(value);
    if (!tag) continue;
    const canonical = allowed.get(tag.toLowerCase());
    if (!canonical) unknown.push(tag);
    if (!tags.includes(canonical ?? tag)) tags.push(canonical ?? tag);
  }

  if (tags.length === 0) errors.push('请至少选择 1 个标签。');
  if (tags.length > 3) errors.push(`标签最多选 3 个（当前 ${tags.length} 个）。`);
  if (unknown.length > 0) {
    const shown = unknown
      .map((tag) => {
        const short = charLength(tag) > 30 ? `${[...tag].slice(0, 30).join('')}…` : tag;
        return `\`${short.replaceAll('`', "'")}\``;
      })
      .join('、');
    errors.push(`标签不在可选列表中：${shown}。可选标签：${config.tags.join('、')}。`);
  }
  return tags;
}

function validateCommonContent(input, config, errors) {
  const name = cleanSingleLine(input.name);
  const nameLength = charLength(name);
  if (nameLength < 2 || nameLength > 60) {
    errors.push(`项目名称需要 2–60 个字符（当前 ${nameLength} 个）。`);
  }

  const tagline = cleanSingleLine(input.tagline);
  const taglineLength = charLength(tagline);
  if (taglineLength < 4 || taglineLength > 80) {
    errors.push(`一句话介绍需要 4–80 个字符（当前 ${taglineLength} 个）。`);
  }

  const description = cleanMultiline(input.description);
  const descriptionLength = charLength(description);
  if (descriptionLength < 10 || descriptionLength > 2000) {
    errors.push(`详细介绍需要 10–2000 个字符（当前 ${descriptionLength} 个）。`);
  }

  const author = normalizeLogin(input.author);
  if (!isValidLogin(author)) {
    errors.push('请填写合法的作者 GitHub 用户名（不需要写 @）。');
  }

  const tags = normalizeTags(input.tags, config, errors);

  const license = cleanSingleLine(input.license);
  if (charLength(license) < 2 || charLength(license) > 60) {
    errors.push('请填写项目许可证（2–60 个字符，如 MIT、Apache-2.0 或「保留所有权利」）。');
  }

  let homepage = '';
  if (input.homepage !== undefined && input.homepage !== null) {
    homepage = String(input.homepage).trim();
  }
  if (homepage && !isValidHttpsUrl(homepage, 300)) {
    errors.push('主页或演示链接必须是合法的 https:// 地址（可留空）。');
  }

  return { name, tagline, description, author, tags, license, homepage };
}

/**
 * Validate a parsed issue-form submission.
 * Returns the record fields (without timestamps) when valid.
 */
export function validateSubmissionFields(fields, config) {
  const errors = [];
  const parsedRepo = parseGitHubRepoUrl(fields.repoUrl);
  if (!parsedRepo.ok) errors.push(parsedRepo.error);

  const content = validateCommonContent(fields, config, errors);

  const confirmations = Array.isArray(fields.confirmations) ? fields.confirmations : [];
  const allChecked =
    confirmations.length >= 2 && confirmations.every((box) => box.checked === true);
  if (!allChecked) {
    errors.push('请勾选「原创与展示授权」中的全部两项。');
  }

  if (errors.length > 0 || !parsedRepo.ok) {
    return { errors, project: null };
  }

  const project = {
    repo: parsedRepo.fullName,
    name: content.name,
    tagline: content.tagline,
    description: content.description,
    author: content.author,
    tags: content.tags,
    license: content.license,
  };
  if (content.homepage) project.homepage = content.homepage;

  return { errors: [], project };
}

/**
 * Validate one projects/*.json record (i.e. after acceptance).
 */
export function validateRecord(record, config) {
  const errors = [];
  if (!record || typeof record !== 'object' || Array.isArray(record)) {
    return { errors: ['条目必须是一个 JSON 对象。'], record: null };
  }

  for (const key of Object.keys(record)) {
    if (!RECORD_KEYS.has(key)) errors.push(`未知字段：${key}`);
  }

  const parsedRepo = parseGitHubRepoUrl(
    typeof record.repo === 'string' ? `https://github.com/${record.repo}` : '',
  );
  if (!parsedRepo.ok || parsedRepo.fullName !== record.repo) {
    errors.push('repo 必须是 owner/repo 形式的 GitHub 仓库标识。');
  }

  const content = validateCommonContent(record, config, errors);

  if (!isValidDate(record.added_at)) {
    errors.push('added_at 必须是 YYYY-MM-DD 格式的日期。');
  }
  if (record.updated_at !== undefined) {
    if (!isValidDate(record.updated_at)) {
      errors.push('updated_at 必须是 YYYY-MM-DD 格式的日期。');
    } else if (isValidDate(record.added_at) && record.updated_at < record.added_at) {
      errors.push('updated_at 不能早于 added_at。');
    }
  }

  if (
    typeof record.issue !== 'string' ||
    !/^https:\/\/github\.com\/[A-Za-z0-9-]+\/[A-Za-z0-9._-]+\/issues\/\d+$/.test(record.issue)
  ) {
    errors.push('issue 必须是指向 GitHub issue 的完整链接。');
  }

  const submittedBy = normalizeLogin(record.submitted_by);
  if (!isValidLogin(submittedBy)) {
    errors.push('submitted_by 必须是合法的 GitHub 用户名。');
  }

  if (errors.length > 0 || !parsedRepo.ok) {
    return { errors, record: null };
  }

  const normalized = {
    repo: record.repo,
    name: content.name,
    tagline: content.tagline,
    description: content.description,
    author: content.author,
    tags: content.tags,
    license: content.license,
  };
  if (content.homepage) normalized.homepage = content.homepage;
  normalized.added_at = record.added_at;
  if (record.updated_at !== undefined) normalized.updated_at = record.updated_at;
  normalized.issue = record.issue;
  normalized.submitted_by = submittedBy;

  return { errors: [], record: normalized };
}

/** File name for a record: lowercase owner--repo.json */
export function recordFileName(repoFullName) {
  return `${repoFullName.toLowerCase().replace('/', '--')}.json`;
}
