/**
 * 一次性 i18n key 重命名脚本（fix-i18n-drift.cjs）
 *
 * 修复已知漂移：将非英文 key 统一为 en.json 中的英文 key。
 * 仅修改 key 名（保留翻译 value）。
 */
const fs = require('fs');
const path = require('path');

const LOCALES_DIR = path.join(__dirname, '..', 'src', 'i18n', 'locales');

// 重命名规则：老 key → 新 key（保持 value 不变）
const RENAMES = [
  // fr: 'secondes' → 'seconds'（key 必须是英文）
  { file: 'fr.json', old: ['common', 'secondes'], new: ['common', 'seconds'] },

  // pt: 三个葡萄牙语化 key → 英文 key
  { file: 'pt.json', old: ['achievements', 'categories', 'disciplina'], new: ['achievements', 'categories', 'discipline'] },
  { file: 'pt.json', old: ['auth', 'ouContinuarCom'], new: ['auth', 'orContinueWith'] },
  { file: 'pt.json', old: ['goals', 'form', 'smart', 'achieável'], new: ['goals', 'form', 'smart', 'achievable'] },

  // ru: 西里尔字母 'е' (U+0435) → 拉丁字母 'e' (U+0065)
  { file: 'ru.json', old: ['training', 'games', 'schult\u0435'], new: ['training', 'games', 'schulte'] },
];

function setDeep(obj, keyPath, value) {
  let cur = obj;
  for (let i = 0; i < keyPath.length - 1; i++) {
    if (cur[keyPath[i]] == null) cur[keyPath[i]] = {};
    cur = cur[keyPath[i]];
  }
  cur[keyPath[keyPath.length - 1]] = value;
}

function getDeep(obj, keyPath) {
  let cur = obj;
  for (const k of keyPath) {
    if (cur == null) return undefined;
    cur = cur[k];
  }
  return cur;
}

function deleteDeep(obj, keyPath) {
  let cur = obj;
  for (let i = 0; i < keyPath.length - 1; i++) {
    if (cur[keyPath[i]] == null) return false;
    cur = cur[keyPath[i]];
  }
  return delete cur[keyPath[keyPath.length - 1]];
}

let totalRenamed = 0;
for (const { file, old: oldKey, new: newKey } of RENAMES) {
  const fp = path.join(LOCALES_DIR, file);
  const data = JSON.parse(fs.readFileSync(fp, 'utf8'));

  const val = getDeep(data, oldKey);
  if (val === undefined) {
    console.log(`⚠ ${file}: 源 key 不存在 [${oldKey.join('.')}]，跳过`);
    continue;
  }

  // 如果目标 key 已存在但值不同 —— 合并（取源值）
  const existing = getDeep(data, newKey);
  if (existing !== undefined && JSON.stringify(existing) !== JSON.stringify(val)) {
    console.log(`⚠ ${file}: 目标 key [${newKey.join('.')}] 已存在但值不同，保留目标不动`);
    deleteDeep(data, oldKey);
  } else {
    deleteDeep(data, oldKey);
    setDeep(data, newKey, val);
    console.log(`✓ ${file}: [${oldKey.join('.')}] → [${newKey.join('.')}]`);
    totalRenamed++;
  }

  fs.writeFileSync(fp, JSON.stringify(data));
}

console.log(`\n✅ 完成 ${totalRenamed} 处重命名`);
