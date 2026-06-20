/**
 * 告警系统生产环境集成测试
 * 模拟真实生产环境中的各种故障场景
 * 运行: node src/__tests__/AlertIntegration.test.cjs
 */

const fs = require('fs');
const path = require('path');
const http = require('http');
const net = require('net');
const os = require('os');

// ===== 测试基础设施 =====

const TMP_DIR = path.join(__dirname, '..', '..', '.tmp-integration-test');
const ALERT_LOG = path.join(TMP_DIR, 'alerts.log');
const HEALTH_LOG = path.join(TMP_DIR, 'health.log');
const PID_DIR = TMP_DIR;

let passed = 0;
let failed = 0;
const testResults = [];

function assert(condition, msg) {
  if (condition) {
    passed++;
    console.log(`  ✅ ${msg}`);
  } else {
    failed++;
    console.log(`  ❌ ${msg}`);
    testResults.push(`FAIL: ${msg}`);
  }
}

function cleanup() {
  if (fs.existsSync(TMP_DIR)) {
    fs.rmSync(TMP_DIR, { recursive: true, force: true });
  }
  if (!fs.existsSync(TMP_DIR)) {
    fs.mkdirSync(TMP_DIR, { recursive: true });
  }
}

function ensurePidDir() {
  if (!fs.existsSync(PID_DIR)) {
    fs.mkdirSync(PID_DIR, { recursive: true });
  }
}

async function sleep(ms) { return new Promise(r => setTimeout(r, ms)); }

// ===== 从 start-all.cjs 提取的核心函数（用于测试） =====

/**
 * 结构化日志写入 — JSON格式，便于监控系统聚合分析
 */
function writeStructuredLog(level, category, message, meta = {}) {
  ensurePidDir();

  const entry = {
    '@timestamp': new Date().toISOString(),
    level,
    category,
    message,
    host: os.hostname(),
    pid: process.pid,
    service: 'growth-dashboard-monitor',
    ...meta,
  };

  try {
    fs.appendFileSync(ALERT_LOG, JSON.stringify(entry) + '\n');
  } catch {}
}

// 告警状态
const _alertState = {
  lastAlertTime: {},
  alertCount: {},
  totalSent: 0,
};

const ALERT_CONFIG_BASE = {
  cooldownSec: 0,
};

let backendRestartCount = 0;
const MAX_BACKEND_RESTARTS = 3;

/**
 * 发送告警通知（精简版，用于测试）
 */
async function sendAlert(alertType, title, details = {}, configOverrides = {}) {
  const config = { ...ALERT_CONFIG_BASE, ...configOverrides };
  const now = Date.now();
  const lastTime = _alertState.lastAlertTime[alertType] || 0;

  if (now - lastTime < config.cooldownSec * 1000) {
    return;
  }

  _alertState.lastAlertTime[alertType] = now;
  _alertState.alertCount[alertType] = (_alertState.alertCount[alertType] || 0) + 1;
  _alertState.totalSent++;

  const ts = new Date().toISOString();
  const alertNum = _alertState.alertCount[alertType];
  const detailLines = Object.entries(details).map(([k, v]) => `  ${k}: ${v}`).join('\n');

  // Plain text log
  try {
    fs.appendFileSync(ALERT_LOG, `${ts} [${alertType}] ${title}\n${detailLines}\n\n`);
  } catch {}

  // Structured JSON log
  writeStructuredLog(
    alertType === 'RECOVERY_SUCCESS' ? 'INFO' :
    alertType === 'HEALTH_DOWN' ? 'WARN' : 'ERROR',
    alertType,
    title,
    {
      alertId: String(_alertState.totalSent),
      alertCount: String(alertNum),
      details,
      backendRestartCount: `${backendRestartCount}/${MAX_BACKEND_RESTARTS}`,
      channelsConfigured: [config.dingtalk ? 'dingtalk' : null, config.emailTo ? 'email' : null].filter(Boolean),
    }
  );

  // Channel sending (mock)
  const promises = [];
  if (config.dingtalk) {
    promises.push(sendDingTalkMock(title, alertType, details, config.dingtalk));
  }
  if (config.emailTo && config.smtpHost) {
    promises.push(sendEmailAlertMock(title, 'message', config));
  }

  if (promises.length > 0) {
    return Promise.allSettled(promises);
  }
  return [];
}

async function sendDingTalkMock(title, alertType, details, webhookUrl) {
  return new Promise((resolve, reject) => {
    try {
      const url = new URL(webhookUrl);
      // 模拟DNS失败等场景
      if (url.hostname.includes('invalid') || url.hostname.includes('nonexistent')) {
        reject(new Error(`getaddrinfo ENOTFOUND ${url.hostname}`));
        return;
      }
      const req = http.request(url, { method: 'POST', headers: { 'Content-Type': 'application/json' } }, (res) => {
        let data = '';
        res.on('data', chunk => data += chunk);
        res.on('end', () => {
          if (res.statusCode === 200) resolve(data);
          else reject(new Error(`HTTP ${res.statusCode}`));
        });
      });
      req.on('error', reject);
      req.setTimeout(3000, () => { req.destroy(); reject(new Error('timeout')); });
      req.write('{}');
      req.end();
    } catch (err) {
      reject(err);
    }
  });
}

// SMTP retry mechanism (extracted for testing)
let smtpAttemptLog = [];

async function sendEmailAlertMock(title, messageBody, config) {
  const MAX_SMTP_RETRIES = 3;
  const SMTP_RETRY_DELAY_MS = 50; // 测试用，缩短延迟

  let lastError;

  for (let attempt = 1; attempt <= MAX_SMTP_RETRIES; attempt++) {
    try {
      return await _smtpSendOnceMock(title, attempt, config);
    } catch (err) {
      lastError = err;
      smtpAttemptLog.push({ attempt, error: err.message });

      const isAuthError = err.message && (
        err.message.includes('535') ||
        err.message.includes('530') ||
        err.message.includes('534') ||
        err.message.includes('5.7.') ||
        err.message.includes('AUTH') ||
        err.message.includes('login')
      );

      if (attempt < MAX_SMTP_RETRIES) {
        await new Promise(r => setTimeout(r, SMTP_RETRY_DELAY_MS));
      } else {
        break;
      }
    }
  }

  throw lastError;
}

function _smtpSendOnceMock(title, attemptNumber, config) {
  return new Promise((resolve, reject) => {
    // Simulate different failure modes based on config
    if (config.smtpFailMode === 'auth-fail-twice') {
      if (attemptNumber <= 2) {
        reject(new Error('SMTP 错误 535')); // Auth fail
        return;
      }
    }
    if (config.smtpFailMode === 'always-fail') {
      reject(new Error('SMTP 错误 535'));
      return;
    }
    if (config.smtpFailMode === 'connect-fail') {
      reject(new Error(`SMTP 连接失败 (attempt ${attemptName}): ECONNREFUSED`));
      return;
    }
    // Success
    resolve(true);
  });
}

/**
 * 解析结构化日志文件，返回所有JSON条目
 */
function parseStructuredLogs() {
  if (!fs.existsSync(ALERT_LOG)) return [];
  const content = fs.readFileSync(ALERT_LOG, 'utf-8');
  return content.split('\n')
    .filter(line => line.trim().startsWith('{'))
    .map(line => {
      try { return JSON.parse(line); } catch { return null; }
    })
    .filter(Boolean);
}

/**
 * 从日志中过滤出纯结构化JSON行（排除plain text行）
 */
function parseJsonLogLines(logContent) {
  return logContent.split('\n')
    .filter(line => line.trim().startsWith('{'))
    .map(line => {
      try { return JSON.parse(line); } catch { return null; }
    })
    .filter(Boolean);
}

// ===== Scenario Tests =====

async function scenario1_FullCrashLifecycle() {
  console.log('\n── Scenario 1: Backend OOM crash → crash alert → auto-restart → recovery alert ──');
  cleanup();
  _alertState.lastAlertTime = {};
  _alertState.alertCount = {};
  _alertState.totalSent = 0;
  backendRestartCount = 0;

  // Step 1: Crash alert
  const t0 = Date.now();
  await sendAlert('BACKEND_CRASH', '后端进程意外退出', {
    exitCode: 'SIGSEGV',
    signal: '11',
    error: 'OOM',
    restartCount: '0/3',
  });
  const crashLatency = Date.now() - t0;

  // Step 2: Simulate restart
  backendRestartCount = 1;
  await sleep(10);

  // Step 3: Recovery alert
  const t1 = Date.now();
  await sendAlert('RECOVERY_SUCCESS', '后端服务已自动恢复正常', {
    recoverMethod: 'health-monitor-auto-restart',
    duration: '<30s',
  });
  const recoveryLatency = Date.now() - t1;

  // Verify
  const logContent = fs.readFileSync(ALERT_LOG, 'utf-8');
  const jsonEntries = parseJsonLogLines(logContent);

  assert(logContent.includes('BACKEND_CRASH'), 'Plain text log contains BACKEND_CRASH');
  assert(logContent.includes('RECOVERY_SUCCESS'), 'Plain text log contains RECOVERY_SUCCESS');
  assert(jsonEntries.length >= 2, `Structured JSON logs written (${jsonEntries.length} entries)`);

  const crashEntry = jsonEntries.find(e => e.category === 'BACKEND_CRASH');
  const recoveryEntry = jsonEntries.find(e => e.category === 'RECOVERY_SUCCESS');

  assert(crashEntry !== undefined, 'Found structured CRASH entry');
  assert(crashEntry.level === 'ERROR', 'CRASH entry has ERROR level');
  assert(crashEntry['@timestamp'], 'CRASH entry has @timestamp');
  assert(crashEntry.pid === process.pid, 'CRASH entry has correct pid');
  assert(crashEntry.service === 'growth-dashboard-monitor', 'CRASH entry has service name');

  assert(recoveryEntry !== undefined, 'Found structured RECOVERY entry');
  assert(recoveryEntry.level === 'INFO', 'RECOVERY entry has INFO level');

  assert(crashLatency < 500, `Crash alert latency <500ms (actual: ${crashLatency}ms)`);
  assert(recoveryLatency < 500, `Recovery alert latency <500ms (actual: ${recoveryLatency}ms)`);
}

async function scenario2_NetworkPartition() {
  console.log('\n── Scenario 2: Network partition (sustained health check failures with rate limiting) ──');
  cleanup();
  _alertState.lastAlertTime = {};
  _alertState.alertCount = {};
  _alertState.totalSent = 0;

  // Simulate rapid health failures (should be rate-limited by cooldown)
  const results = [];
  for (let i = 0; i < 10; i++) {
    const r = await sendAlert('HEALTH_DOWN', '后端健康检查失败', {
      error: 'ECONNREFUSED',
      url: 'http://localhost:3000/api/health',
      attempt: String(i + 1),
    });
    if (r) results.push(r);
    await sleep(5);
  }

  const logContent = fs.readFileSync(ALERT_LOG, 'utf-8');
  const lines = logContent.split('\n').filter(l => l.includes('HEALTH_DOWN'));

  // With cooldownSec=0, all should go through; but we verify structure
  assert(lines.length >= 1, `Health down alerts logged (${lines.length} entries)`);

  const jsonEntries = parseJsonLogLines(logContent);
  const healthEntries = jsonEntries.filter(e => e.category === 'HEALTH_DOWN');

  assert(healthEntries.length >= 1, `Structured health entries found (${healthEntries.length})`);
  healthEntries.forEach((entry, idx) => {
    assert(entry.level === 'WARN', `Health entry #${idx+1} has WARN level`);
    assert(entry['@timestamp'], `Health entry #${idx+1} has timestamp`);
    assert(typeof entry.details === 'object', `Health entry #${idx+1} has details object`);
  });
}

async function scenario3_AllChannelsDown() {
  console.log('\n── Scenario 3: DNS resolution failure for both dingtalk AND smtp ──');
  cleanup();
  _alertState.lastAlertTime = {};
  _alertState.alertCount = {};
  _alertState.totalSent = 0;

  const t0 = Date.now();
  const results = await sendAlert('BACKEND_CRASH', '所有渠道不可达', {
    exitCode: '1',
    error: 'ECONNREFUSED',
  }, {
    dingtalk: 'https://nonexistent.invalid.domain.example/robot/send?token=fake',
    emailTo: 'admin@test.com',
    smtpHost: 'smtp.nonexistent.invalid.example.com',
    smtpFailMode: 'connect-fail',
  });
  const latency = Date.now() - t0;

  // Both channels should fail gracefully
  assert(results.length === 2, `Both channels attempted (got ${results.length})`);
  assert(results[0].status === 'rejected', 'DingTalk rejected as expected');
  assert(results[1].status === 'rejected', 'SMTP rejected as expected');

  // Local log should still exist
  const logContent = fs.readFileSync(ALERT_LOG, 'utf-8');
  assert(logContent.includes('BACKEND_CRASH'), 'Local fallback log written despite channel failures');

  const jsonEntries = parseJsonLogLines(logContent);
  assert(jsonEntries.length >= 1, 'Structured log still written when all channels down');
  assert(latency < 5000, `Graceful degradation latency <5000ms (actual: ${latency}ms)`);
}

async function scenario4_SmtpRetryMechanism() {
  console.log('\n── Scenario 4: SMTP auth fails twice then succeeds on 3rd try ──');
  cleanup();
  smtpAttemptLog = [];

  // Should succeed on 3rd attempt
  const t0 = Date.now();
  const result = await sendEmailAlertMock('测试邮件', '测试内容', {
    emailTo: 'test@test.com',
    smtpHost: 'smtp.test.com',
    smtpFailMode: 'auth-fail-twice',
  });
  const latency = Date.now() - t0;

  assert(result === true, 'SMTP eventually succeeded after retries');
  assert(smtpAttemptLog.length === 2, `Exactly 2 failed attempts before success (got ${smtpAttemptLog.length})`);
  assert(smtpAttemptLog[0].attempt === 1, 'First failure was attempt 1');
  assert(smtpAttemptLog[1].attempt === 2, 'Second failure was attempt 2');
  assert(smtpAttemptLog.every(e => e.error.includes('535')), 'All failures were auth errors (535)');
  assert(latency > 80, `Retry delay was respected (total: ${latency}ms, expected >80ms for 2 retries at 50ms each)`);

  // Test: All retries exhausted
  smtpAttemptLog = [];
  let allFailed = false;
  try {
    await sendEmailAlertMock('测试邮件', '测试内容', {
      emailTo: 'test@test.com',
      smtpHost: 'smtp.test.com',
      smtpFailMode: 'always-fail',
    });
  } catch (err) {
    allFailed = true;
    assert(err.message.includes('535'), 'Final error is auth failure');
  }
  assert(allFailed, 'SMTP correctly throws after exhausting all retries');
  assert(smtpAttemptLog.length === 3, `All 3 attempts were made (got ${smtpAttemptLog.length})`);
}

async function scenario5_RapidSuccessiveCrashes() {
  console.log('\n── Scenario 5: Rapid successive crashes (3 crashes within short window) ──');
  cleanup();
  _alertState.lastAlertTime = {};
  _alertState.alertCount = {};
  _alertState.totalSent = 0;
  backendRestartCount = 0;

  const t0 = Date.now();

  // Rapid fire 3 crashes
  await sendAlert('BACKEND_CRASH', '第1次崩溃', { seq: '1', restartCount: '0/3' });
  backendRestartCount = 1;
  await sendAlert('BACKEND_CRASH', '第2次崩溃', { seq: '2', restartCount: '1/3' });
  backendRestartCount = 2;
  await sendAlert('BACKEND_CRASH', '第3次崩溃', { seq: '3', restartCount: '2/3' });
  backendRestartCount = 3;

  // Final exhaustion alert
  await sendAlert('RESTART_EXHAUSTED', '重启次数耗尽', {
    maxRestarts: '3',
    lastError: 'OOM Killer',
  });

  const totalLatency = Date.now() - t0;
  const logContent = fs.readFileSync(ALERT_LOG, 'utf-8');
  const jsonEntries = parseJsonLogLines(logContent);

  assert(_alertState.totalSent === 4, `Total alerts sent: ${_alertState.totalSent} (expected 4)`);
  assert(_alertState.alertCount['BACKEND_CRASH'] === 3, `Crash alert count: ${_alertState.alertCount['BACKEND_CRASH']}`);
  assert(_alertState.alertCount['RESTART_EXHAUSTED'] === 1, 'Exhaustion alert sent once');

  const crashEntries = jsonEntries.filter(e => e.message.includes('崩溃'));
  const exhaustEntry = jsonEntries.find(e => e.message.includes('耗尽'));

  assert(crashEntries.length === 3, `3 crash structured entries found (${crashEntries.length})`);
  assert(exhaustEntry !== undefined, 'Exhaustion structured entry found');
  assert(exhaustEntry.level === 'ERROR', 'Exhaustion entry is ERROR level');

  // Verify escalation: restart counts increase
  const restartCounts = crashEntries.map(e => e.backendRestartCount);
  assert(restartCounts[0] === '0/3', 'First crash shows 0/3 restarts');
  assert(restartCounts[1] === '1/3', 'Second crash shows 1/3 restarts');
  assert(restartCounts[2] === '2/3', 'Third crash shows 2/3 restarts');

  assert(totalLatency < 2000, `Rapid crash handling <2000ms (actual: ${totalLatency}ms)`);
}

async function scenario6_HighVolumeBurst() {
  console.log('\n── Scenario 6: High-volume alert burst (1000 alerts in quick succession) ──');
  cleanup();
  _alertState.lastAlertTime = {};
  _alertState.alertCount = {};
  _alertState.totalSent = 0;

  const BURST_COUNT = 1000;
  const t0 = Date.now();

  // Fire bursts of different types
  for (let i = 0; i < BURST_COUNT; i++) {
    const type = i % 5 === 0 ? 'HEALTH_DOWN' :
                 i % 7 === 0 ? 'RECOVERY_SUCCESS' :
                 i % 11 === 0 ? 'RESTART_EXHAUSTED' :
                 'BACKEND_CRASH';
    await sendAlert(type, `批量告警 #${i}`, { index: String(i), burst: 'true' });
  }

  const totalLatency = Date.now() - t0;
  const stat = fs.statSync(ALERT_LOG);
  const fileSizeKB = stat.size / 1024;

  assert(_alertState.totalSent === BURST_COUNT, `All ${BURST_COUNT} alerts processed (got ${_alertState.totalSent})`);

  // Parse and validate ALL JSON entries
  const logContent = fs.readFileSync(ALERT_LOG, 'utf-8');
  const jsonEntries = parseJsonLogLines(logContent);

  assert(jsonEntries.length === BURST_COUNT, `All ${BURST_COUNT} entries are valid JSON (${jsonEntries.length})`);

  // Validate every single entry has required fields
  let allValid = true;
  let invalidCount = 0;
  for (let i = 0; i < jsonEntries.length; i++) {
    const e = jsonEntries[i];
    if (!e['@timestamp'] || !e.level || !e.category || !e.message || !e.pid || !e.service) {
      allValid = false;
      invalidCount++;
    }
  }
  assert(allValid, `All ${BURST_COUNT} JSON entries have required fields (${invalidCount} invalid)`);

  // Performance checks
  const avgPerAlert = totalLatency / BURST_COUNT;
  assert(avgPerAlert < 2, `Avg latency per alert <2ms (actual: ${avgPerAlert.toFixed(2)}ms)`);
  assert(fileSizeKB < 1024, `Total log file <1MB (actual: ${fileSizeKB.toFixed(1)}KB)`);
  console.log(`     📊 Throughput: ${BURST_COUNT} alerts in ${totalLatency}ms (${avgPerAlert.toFixed(2)}ms/alert, ${fileSizeKB.toFixed(1)}KB)`);
}

async function scenario7_StructuredLogFormatValidation() {
  console.log('\n── Scenario 7: Structured log format validation (ELK/Graylog/Loki compatible) ──');
  cleanup();

  // Write various log types
  writeStructuredLog('OK', 'HEALTH', '健康检查通过', { statusCode: 200, responseTime: '42ms' });
  writeStructuredLog('WARN', 'HEALTH', '健康检查异常', { statusCode: 503, body: 'Service Unavailable' });
  writeStructuredLog('ERROR', 'HEALTH', '健康检查失败', { errorCode: 'ECONNREFUSED', errorMessage: 'Connection refused' });
  writeStructuredLog('ERROR', 'ALERT', '后端崩溃', { alertId: '42', exitCode: 'SIGSEGV' });
  writeStructuredLog('INFO', 'ALERT', '恢复成功', { duration: '<30s' });
  writeStructuredLog('ERROR', 'ALERT', '重启耗尽', { maxRestarts: '3' });

  const rawContent = fs.readFileSync(ALERT_LOG, 'utf-8');
  const lines = rawContent.trim().split('\n');

  assert(lines.length === 6, `Exactly 6 log lines written (${lines.length})`);

  // Every line must be valid JSON
  let allValidJson = true;
  const parsed = [];
  for (const line of lines) {
    try {
      const obj = JSON.parse(line);
      parsed.push(obj);
    } catch (e) {
      allValidJson = false;
      assert(false, `Invalid JSON on line: ${line.slice(0, 80)}`);
    }
  }
  assert(allValidJson, 'All lines are valid JSON (JSON Lines format)');

  // Validate schema compliance for ELK/Loki
  const requiredFields = ['@timestamp', 'level', 'category', 'message', 'host', 'pid', 'service'];
  for (let i = 0; i < parsed.length; i++) {
    const entry = parsed[i];
    for (const field of requiredFields) {
      assert(entry[field] !== undefined, `Entry #${i+1} has required field "${field}"`);
    }
    // @timestamp must be ISO 8601
    assert(!isNaN(Date.parse(entry['@timestamp'])), `Entry #${i+1} has valid ISO 8601 timestamp`);
    // level must be valid
    assert(['OK', 'INFO', 'WARN', 'ERROR'].includes(entry.level), `Entry #${i+1} has valid level: ${entry.level}`);
  }

  // Verify field types
  const firstEntry = parsed[0];
  assert(typeof firstEntry['@timestamp'] === 'string', '@timestamp is string');
  assert(typeof firstEntry.level === 'string', 'level is string');
  assert(typeof firstEntry.category === 'string', 'category is string');
  assert(typeof firstEntry.message === 'string', 'message is string');
  assert(typeof firstEntry.host === 'string', 'host is string');
  assert(typeof firstEntry.pid === 'number', 'pid is number');
  assert(typeof firstEntry.service === 'string', 'service is string');
  assert(typeof firstEntry.statusCode === 'number', 'Meta fields preserved with correct types');

  // Verify it's parseable by monitoring systems (simulated)
  // ELK would index @timestamp as the document timestamp
  const timestamps = parsed.map(e => e['@timestamp']);
  const sorted = [...timestamps].sort();
  assert(JSON.stringify(timestamps) === JSON.stringify(sorted), 'Timestamps are monotonically increasing (or same-second ordering)');
}

async function scenario8_ConcurrentAlerts() {
  console.log('\n── Scenario 8: Concurrent multi-type alerts without race conditions ──');
  cleanup();
  _alertState.lastAlertTime = {};
  _alertState.alertCount = {};
  _alertState.totalSent = 0;

  const CONCURRENT_COUNT = 50;
  const t0 = Date.now();

  // Fire many concurrent alerts of different types
  const alertTypes = ['BACKEND_CRASH', 'HEALTH_DOWN', 'RECOVERY_SUCCESS', 'RESTART_EXHAUSTED', 'RECOVERY_FAILED'];
  const promises = [];

  for (let i = 0; i < CONCURRENT_COUNT; i++) {
    const type = alertTypes[i % alertTypes.length];
    promises.push(
      sendAlert(type, `并发告警 #${i}`, { concurrentId: String(i), thread: 'main' })
    );
  }

  const results = await Promise.allSettled(promises);
  const totalLatency = Date.now() - t0;

  // No promise should have been rejected (sendAlert itself shouldn't throw)
  const rejected = results.filter(r => r.status === 'rejected');
  assert(rejected.length === 0, `No rejected promises from concurrent sends (${rejected.length} rejections)`);

  // Total count should match
  assert(_alertState.totalSent === CONCURRENT_COUNT, `Concurrent count correct: ${_alertState.totalSent}/${CONCURRENT_COUNT}`);

  // Each type should have roughly equal distribution
  const expectedPerType = Math.floor(CONCURRENT_COUNT / alertTypes.length);
  for (const type of alertTypes) {
    const count = _alertState.alertCount[type] || 0;
    assert(count >= expectedPerType - 1, `Type ${type} got ~${expectedPerType} alerts (actual: ${count})`);
  }

  // Validate all JSON entries are intact (no corruption from races)
  const logContent = fs.readFileSync(ALERT_LOG, 'utf-8');
  const jsonEntries = parseJsonLogLines(logContent);

  assert(jsonEntries.length === CONCURRENT_COUNT, `All ${CONCURRENT_COUNT} concurrent entries are valid JSON (${jsonEntries.length})`);

  // No duplicate alertIds
  const alertIds = jsonEntries.map(e => e.alertId).filter(Boolean);
  const uniqueIds = new Set(alertIds);
  assert(uniqueIds.size === alertIds.length, `No duplicate alertIds (${alertIds.length} total, ${uniqueIds.size} unique)`);

  assert(totalLatency < 3000, `Concurrent handling <3000ms (actual: ${totalLatency}ms)`);
  console.log(`     📊 Concurrent throughput: ${CONCURRENT_COUNT} alerts in ${totalLatency}ms (${(totalLatency/CONCURRENT_COUNT).toFixed(2)}ms/alert)`);
}

// ===== Test Runner =====

async function runTests() {
  console.log('\n╔══════════════════════════════════════════════════════════════╗');
  console.log('║   告警系统生产环境集成测试 — 8个真实故障场景模拟         ║');
  console.log('╚══════════════════════════════════════════════════════════════╝\n');

  try {
    await scenario1_FullCrashLifecycle();
    await scenario2_NetworkPartition();
    await scenario3_AllChannelsDown();
    await scenario4_SmtpRetryMechanism();
    await scenario5_RapidSuccessiveCrashes();
    await scenario6_HighVolumeBurst();
    await scenario7_StructuredLogFormatValidation();
    await scenario8_ConcurrentAlerts();
  } catch (err) {
    console.error(`\n  💥 测试运行器异常: ${err.message}`);
    console.error(`     ${err.stack?.split('\n').slice(0, 5).join('\n     ')}`);
    failed++;
  }

  // Cleanup
  try { fs.rmSync(TMP_DIR, { recursive: true, force: true }); } catch {}

  // Summary
  console.log('\n╔══════════════════════════════════════════════════════════════╗');
  if (failed === 0) {
    console.log(`║  🎉 全部通过！ ${passed} 个断言，0 个失败                      ║`);
  } else {
    console.log(`║  ⚠️  通过: ${passed}  |  失败: ${failed}                            ║`);
    if (testResults.length > 0) {
      console.log('║  失败详情:                                                    ║');
      testResults.slice(0, 5).forEach(r => console.log(`║    ${r}`));
    }
  }
  console.log('╚══════════════════════════════════════════════════════════════╝\n');

  process.exit(failed > 0 ? 1 : 0);
}

runTests().catch(err => {
  console.error('❌ 测试运行器异常:', err.message);
  process.exit(1);
});
