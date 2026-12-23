#!/usr/bin/env node
import { loadConfig, ROOT } from './lib/config.mjs';
import { loadRegistry } from './lib/registry.mjs';

const root = process.env.BOARD_ROOT || ROOT;
const config = loadConfig(root);
const { records, errors } = loadRegistry(root, config);

if (errors.length > 0) {
  console.error('❌ projects/ 校验未通过：');
  for (const error of errors) console.error(`- ${error}`);
  process.exit(1);
}

console.log(`✅ 配置有效，共 ${records.length} 个已收录项目，全部校验通过。`);
