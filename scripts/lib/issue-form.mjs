/**
 * Parses the Markdown that GitHub renders for an issue-form submission.
 * The issue body is treated strictly as untrusted data — never executed.
 */

export const SUBMISSION_LABELS = {
  name: '项目名称',
  repo: '项目仓库',
  tagline: '一句话介绍',
  description: '详细介绍',
  author: '作者 GitHub 账号',
  tags: '标签',
  license: '项目许可证',
  homepage: '主页或演示链接',
  confirmation: '原创与展示授权',
};

export const CHANGE_LABELS = {
  requestType: '申请类型',
  repo: '项目仓库',
  details: '补充说明',
  confirmation: '身份确认',
};

export const CHANGE_REQUEST_TYPES = {
  removal: '下架收录条目',
  other: '其他权利问题',
};

const KNOWN_LABELS = new Set([
  ...Object.values(SUBMISSION_LABELS),
  ...Object.values(CHANGE_LABELS),
]);

const NO_RESPONSE = '_No response_';

function normalizeNewlines(value) {
  return String(value ?? '').replace(/\r\n?/g, '\n');
}

/**
 * Split an issue body into sections keyed by known form labels.
 * Unknown headings (for example Markdown the author typed in a textarea)
 * stay inside the current field's content.
 */
export function parseSections(body) {
  const lines = normalizeNewlines(body).split('\n');
  const sections = {};
  let current = null;

  for (const line of lines) {
    const match = line.match(/^###\s+(.+?)\s*$/);
    const heading = match ? match[1].trim() : null;
    if (heading && KNOWN_LABELS.has(heading) && !(heading in sections)) {
      current = [];
      sections[heading] = current;
    } else if (current) {
      current.push(line);
    }
  }

  const result = {};
  for (const [label, content] of Object.entries(sections)) {
    const text = content.join('\n').trim();
    result[label] = text === NO_RESPONSE ? '' : text;
  }
  return result;
}

export function detectIssueKind(body) {
  const sections = parseSections(body);
  if (
    CHANGE_LABELS.requestType in sections ||
    CHANGE_LABELS.confirmation in sections
  ) {
    return 'change';
  }
  if (
    SUBMISSION_LABELS.tagline in sections ||
    SUBMISSION_LABELS.confirmation in sections
  ) {
    return 'submission';
  }
  return 'unknown';
}

export function parseCheckboxes(text) {
  const boxes = [];
  for (const line of normalizeNewlines(text).split('\n')) {
    const match = line.match(/^\s*[-*]\s+\[([ xX])\]\s*(.*)$/);
    if (match) {
      boxes.push({ checked: match[1].toLowerCase() === 'x', label: match[2].trim() });
    }
  }
  return boxes;
}

/**
 * A multi-select dropdown is rendered either as comma-separated values or
 * as a list. Accept both, and trim decoration the author may have typed.
 */
export function parseListAnswer(text) {
  const items = [];
  for (const line of normalizeNewlines(text).split('\n')) {
    for (const piece of line.split(/[,，、]/)) {
      const item = piece
        .trim()
        .replace(/^[-*]\s+/, '')
        .replace(/^`+|`+$/g, '')
        .trim();
      if (item && item !== NO_RESPONSE) items.push(item);
    }
  }
  return items;
}

/**
 * GitHub renders a textarea with `render: text` as a fenced code block.
 * Undo that wrapper so the stored, displayed description is the author's text.
 */
export function stripOuterCodeFence(text) {
  const value = normalizeNewlines(text).trim();
  const match = value.match(/^```[^\n]*\n([\s\S]*?)\n```$/);
  return match ? match[1].trim() : value;
}

export function parseSubmissionIssue(body) {
  const sections = parseSections(body);
  const get = (label) => sections[label] ?? '';
  return {
    name: get(SUBMISSION_LABELS.name).trim(),
    repoUrl: get(SUBMISSION_LABELS.repo).trim(),
    tagline: get(SUBMISSION_LABELS.tagline).trim(),
    description: stripOuterCodeFence(get(SUBMISSION_LABELS.description)),
    author: get(SUBMISSION_LABELS.author).trim(),
    tags: parseListAnswer(get(SUBMISSION_LABELS.tags)),
    license: get(SUBMISSION_LABELS.license).trim(),
    homepage: get(SUBMISSION_LABELS.homepage).trim(),
    confirmations: parseCheckboxes(get(SUBMISSION_LABELS.confirmation)),
    sectionsPresent: Object.fromEntries(
      Object.values(SUBMISSION_LABELS).map((label) => [label, label in sections]),
    ),
  };
}

export function parseChangeIssue(body) {
  const sections = parseSections(body);
  const get = (label) => sections[label] ?? '';
  return {
    requestType: get(CHANGE_LABELS.requestType).trim(),
    repoUrl: get(CHANGE_LABELS.repo).trim(),
    details: get(CHANGE_LABELS.details),
    confirmations: parseCheckboxes(get(CHANGE_LABELS.confirmation)),
    sectionsPresent: Object.fromEntries(
      Object.values(CHANGE_LABELS).map((label) => [label, label in sections]),
    ),
  };
}
