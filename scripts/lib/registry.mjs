import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';

import { loadConfig, ROOT } from './config.mjs';
import { recordFileName, validateRecord } from './validate-core.mjs';

export function compareRecords(a, b) {
  if (a.added_at !== b.added_at) return a.added_at < b.added_at ? 1 : -1;
  const left = a.repo.toLowerCase();
  const right = b.repo.toLowerCase();
  return left < right ? -1 : left > right ? 1 : 0;
}

export function sortRecords(records) {
  return [...records].sort(compareRecords);
}

/**
 * Reads and validates every projects/*.json file.
 * Returns { records, errors }. Records are sorted newest first.
 */
export function loadRegistry(root = ROOT, config = loadConfig(root)) {
  const dir = path.join(root, 'projects');
  const errors = [];
  const records = [];
  const seen = new Map();

  let files = [];
  try {
    files = readdirSync(dir, { withFileTypes: true })
      .filter((entry) => entry.isFile() && entry.name.endsWith('.json'))
      .map((entry) => entry.name)
      .sort();
  } catch (error) {
    errors.push(`无法读取 projects/ 目录：${error.message}`);
    return { records, errors };
  }

  for (const file of files) {
    let parsed;
    try {
      parsed = JSON.parse(readFileSync(path.join(dir, file), 'utf8'));
    } catch (error) {
      errors.push(`projects/${file}：不是合法的 JSON（${error.message}）`);
      continue;
    }

    const { errors: recordErrors, record } = validateRecord(parsed, config);
    if (recordErrors.length > 0 || !record) {
      errors.push(`projects/${file}：\n  - ${recordErrors.join('\n  - ')}`);
      continue;
    }

    const expected = recordFileName(record.repo);
    if (file !== expected) {
      errors.push(`projects/${file}：文件名应为 ${expected}（由仓库名小写、/ 换成 -- 得到）。`);
    }

    const key = record.repo.toLowerCase();
    if (seen.has(key)) {
      errors.push(`projects/${file}：仓库 ${record.repo} 已在 projects/${seen.get(key)} 中收录，不能重复。`);
      continue;
    }
    seen.set(key, file);
    records.push(record);
  }

  return { records: sortRecords(records), errors };
}

export function getRecordFile(root, repoFullName) {
  return path.join(root, 'projects', recordFileName(repoFullName));
}
