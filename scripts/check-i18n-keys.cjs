/**
 * i18n Key 漂移检查
 *
 * 目的：所有 locale 文件的 key 树必须完全一致（不允许某个语言缺少翻译 key）
 *
 * 用法：
 *   node scripts/check-i18n-keys.cjs          # 输出报告，exit 0 即使有漂移
 *   node scripts/check-i18n-keys.cjs --strict # 漂移时 exit 1（CI 用）
 *
 * 输出：哪个 locale 缺/多了哪些 key，相对参考（en.json），
 *      并打印每种 locale 的 key 数量。
 */

const fs = require('fs');
const path = require('path');

const LOCALES_DIR = path.join(__dirname, '..', 'src', 'i18n', 'locales');
const REFERENCE_LOCALE = 'en'; // 漂移对比的基准
const STRICT = process.argv.includes('--strict');

function flattenKeys(obj, prefix = '') {
  const out = [];
  if (obj && typeof obj === 'object' && !Array.isArray(obj)) {
    for (const [k, v] of Object.entries(obj)) {
      const next = prefix ? `${prefix}.${k}` : k;
      if (v && typeof v === 'object' && !Array.isArray(v)) {
        out.push(...flattenKeys(v, next));
      } else {
        out.push(next);
      }
    }
  }
  return out;
}

function color(s, c) {
  const codes = { red: 31, green: 32, yellow: 33, cyan: 36, gray: 90 };
  return process.stdout.isTTY ? `\x1b[${codes[c] || 0}m${s}\x1b[0m` : s;
}

function main() {
  if (!fs.existsSync(LOCALES_DIR)) {
    console.error(`✘ locales 目录不存在: ${LOCALES_DIR}`);
    process.exit(2);
  }

  const files = fs.readdirSync(LOCALES_DIR)
    .filter((f) => f.endsWith('.json'))
    .sort();
  if (files.length === 0) {
    console.error('✘ 未找到任何 locale 文件');
    process.exit(2);
  }

  // 读取所有 locale
  const locales = {};
  for (const f of files) {
    const code = f.replace(/\.json$/, '');
    try {
      locales[code] = JSON.parse(fs.readFileSync(path.join(LOCALES_DIR, f), 'utf8'));
    } catch (e) {
      console.error(`✘ ${f} 不是合法 JSON: ${e.message}`);
      process.exit(2);
    }
  }

  if (!locales[REFERENCE_LOCALE]) {
    console.error(`✘ 找不到参考 locale: ${REFERENCE_LOCALE}.json`);
    process.exit(2);
  }

  // 收集每个 locale 的 key 树
  const keySets = {};
  for (const [code, data] of Object.entries(locales)) {
    keySets[code] = new Set(flattenKeys(data));
  }

  // 输出每个 locale 的 key 数量
  console.log(color('\n📊 Locale 概览', 'cyan'));
  console.log('─'.repeat(50));
  const referenceCount = keySets[REFERENCE_LOCALE].size;
  for (const code of Object.keys(keySets).sort()) {
    const count = keySets[code].size;
    const diff = count - referenceCount;
    let badge = color('✓', 'green');
    let suffix = '';
    if (diff < 0) { badge = color('✘', 'red'); suffix = ` (少 ${-diff})`; }
    else if (diff > 0) { badge = color('⚠', 'yellow'); suffix = ` (多 ${diff})`; }
    console.log(`  ${badge} ${code.padEnd(6)} ${String(count).padStart(4)} keys${color(suffix, 'gray')}`);
  }
  console.log('');

  // 漂移检测
  const refSet = keySets[REFERENCE_LOCALE];
  const driftReport = [];
  for (const code of Object.keys(keySets).sort()) {
    if (code === REFERENCE_LOCALE) continue;
    const cur = keySets[code];
    const missing = [...refSet].filter((k) => !cur.has(k)).sort();
    const extra = [...cur].filter((k) => !refSet.has(k)).sort();
    if (missing.length === 0 && extra.length === 0) continue;
    driftReport.push({ code, missing, extra });
  }

  if (driftReport.length === 0) {
    console.log(color('✅ 所有 locale 文件 key 树完全一致\n', 'green'));
    process.exit(0);
  }

  console.log(color('❌ 检测到 key 漂移', 'red'));
  console.log('─'.repeat(50));
  for (const { code, missing, extra } of driftReport) {
    console.log(color(`\n  [${code}]`, 'yellow'));
    if (missing.length > 0) {
      console.log(color(`    缺 ${missing.length} 个 key（参考 ${REFERENCE_LOCALE}）:`, 'red'));
      for (const k of missing) console.log(color(`      - ${k}`, 'red'));
    }
    if (extra.length > 0) {
      console.log(color(`    多 ${extra.length} 个 key（参考 ${REFERENCE_LOCALE}）:`, 'yellow'));
      for (const k of extra) console.log(color(`      + ${k}`, 'yellow'));
    }
  }
  console.log('');

  // 汇总
  const totalMissing = driftReport.reduce((s, d) => s + d.missing.length, 0);
  const totalExtra = driftReport.reduce((s, d) => s + d.extra.length, 0);
  console.log(color(`📈 汇总: ${driftReport.length} 个 locale 有漂移, 共 ${totalMissing} 缺, ${totalExtra} 多\n`, 'yellow'));

  if (STRICT) {
    console.error(color('💥 --strict 模式：检测到漂移，退出码 1', 'red'));
    process.exit(1);
  } else {
    console.log(color('ℹ 非 strict 模式：仅报告，不退出失败。CI 中请加 --strict\n', 'gray'));
    process.exit(0);
  }
}

main();
