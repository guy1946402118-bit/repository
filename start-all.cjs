const { spawn, exec, execSync } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');

const COLORS = {
  RED: '\x1b[31m',
  GREEN: '\x1b[32m',
  YELLOW: '\x1b[33m',
  BLUE: '\x1b[34m',
  PURPLE: '\x1b[35m',
  CYAN: '\x1b[36m',
  WHITE: '\x1b[37m',
  DIM: '\x1b[2m',
  RESET: '\x1b[0m'
};

function getLocalIP() {
  const interfaces = os.networkInterfaces();
  for (const name of Object.keys(interfaces)) {
    const nets = interfaces[name];
    if (!nets) continue;
    for (const net of nets) {
      if (net.family === 'IPv4' && !net.internal) {
        return net.address;
      }
    }
  }
  return '127.0.0.1';
}

const LOCAL_IP = getLocalIP();

/**
 * 获取本地时间字符串（而非 UTC），解决时区不对等问题
 * 格式: 2026-06-18 12:30:45.123  或 2026-06-18T12:30:45.123+08:00
 */
function getLocalTime(iso = false) {
  const d = new Date();
  const pad = (n, len = 2) => String(n).padStart(len, '0');
  const y = d.getFullYear();
  const mo = pad(d.getMonth() + 1);
  const day = pad(d.getDate());
  const h = pad(d.getHours());
  const mi = pad(d.getMinutes());
  const s = pad(d.getSeconds());
  const ms = pad(d.getMilliseconds(), 3);
  if (iso) {
    const offset = -d.getTimezoneOffset();
    const sign = offset >= 0 ? '+' : '-';
    const oh = pad(Math.floor(Math.abs(offset) / 60));
    const om = pad(Math.abs(offset) % 60);
    return `${y}-${mo}-${day}T${h}:${mi}:${s}.${ms}${sign}${oh}:${om}`;
  }
  return `${y}-${mo}-${day} ${h}:${mi}:${s}.${ms}`;
}

/**
 * 获取本地时间短的格式化字符串（日志用）
 * 格式: 12:30:45
 */
function getLocalTimeShort() {
  const d = new Date();
  const pad = (n) => String(n).padStart(2, '0');
  return `${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
}

/**
 * 将日志写入启动日志文件
 * @param {string} level - 日志级别
 * @param {string} msg - 消息内容
 * @param {Object} meta - 附加元数据
 */
function writeStartupLog(level, msg, meta = {}) {
  if (!LOG_TO_FILE) return;
  try {
    ensurePidDir();
    const entry = {
      ts: getLocalTime(),
      session: SESSION_ID,
      level,
      msg,
      ...meta,
    };
    fs.appendFileSync(STARTUP_LOG, JSON.stringify(entry) + '\n');
  } catch (e) {
    // 静默失败，避免日志写入异常影响主流程
  }
}

function log(msg, color = COLORS.WHITE) {
  console.log(color + msg + COLORS.RESET);
  writeStartupLog('INFO', msg);
}

function logError(msg) {
  console.log(COLORS.RED + msg + COLORS.RESET);
  writeStartupLog('ERROR', msg);
}

function logSuccess(msg) {
  console.log(COLORS.GREEN + msg + COLORS.RESET);
  writeStartupLog('OK', msg);
}

function logInfo(msg) {
  console.log(COLORS.CYAN + msg + COLORS.RESET);
  writeStartupLog('INFO', msg);
}

function logWarning(msg) {
  console.log(COLORS.YELLOW + msg + COLORS.RESET);
  writeStartupLog('WARN', msg);
}

function logDebug(msg) {
  console.log(COLORS.DIM + msg + COLORS.RESET);
  writeStartupLog('DEBUG', msg);
}

function logStep(step, msg) {
  const ts = getLocalTime();
  console.log(`${COLORS.DIM}${ts}${COLORS.RESET} ${COLORS.BLUE}[${step}]${COLORS.RESET} ${msg}`);
  writeStartupLog('STEP', `[${step}] ${msg}`, { step });
}

/**
 * 输出一组 KV 格式的诊断信息
 */
function logKV(label, value, level = 'DEBUG') {
  const fn = level === 'WARN' ? logWarning : level === 'ERROR' ? logError : level === 'INFO' ? logInfo : logDebug;
  fn(`  ${COLORS.DIM}│${COLORS.RESET} ${COLORS.CYAN}${label}${COLORS.RESET}: ${value}`);
  writeStartupLog(level, `${label}: ${value}`, { key: label, value });
}

/**
 * 输出分隔线
 */
function logSeparator(char = '─', length = 60) {
  const line = char.repeat(length);
  console.log(COLORS.DIM + line + COLORS.RESET);
}

function delay(ms) {
  return new Promise(resolve => setTimeout(resolve, ms));
}

// ===== 配置常量 =====
// 项目根目录（脚本自身所在目录），用于确保从任何目录调用都能正确解析相对路径
const PROJECT_ROOT = __dirname;
const PID_DIR = process.env.PID_DIR || '/tmp/growth-dashboard';
const PID_FILE = path.join(PID_DIR, 'backend.pid');
const HEALTH_LOG = path.join(PID_DIR, 'health.log');
const ALERT_LOG = path.join(PID_DIR, 'alerts.log');
const STARTUP_LOG = path.join(PID_DIR, 'startup.log');

// 启动会话ID（用于关联所有日志）
const SESSION_ID = `${new Date().toISOString().replace(/[:.]/g, '-')}-${process.pid}`;

// 是否启用文件日志（可通过 NO_LOG_FILE=1 关闭）
const LOG_TO_FILE = process.env.NO_LOG_FILE !== '1';

const ALERT_CONFIG = {
  cooldownSec: parseInt(process.env.ALERT_COOLDOWN || '300', 10),
  dingtalk: process.env.DINGTALK_WEBHOOK || null,
  emailTo: process.env.SMTP_TO || null,
  smtpHost: process.env.SMTP_HOST || null,
  smtpPort: parseInt(process.env.SMTP_PORT || '587', 10),
  smtpUser: process.env.SMTP_USER || null,
  smtpPass: process.env.SMTP_PASS || null,
  smtpFrom: process.env.SMTP_FROM || ('growth-dashboard@' + os.hostname()),
};

const _alertState = {
  lastAlertTime: {},
  alertCount: {},
  totalSent: 0,
};

function ensurePidDir() {
  if (!fs.existsSync(PID_DIR)) {
    fs.mkdirSync(PID_DIR, { recursive: true });
  }
}

/**
 * 结构化日志写入 — JSON格式，便于监控系统聚合分析
 * @param {string} level - 'INFO'|'WARN'|'ERROR'|'OK'
 * @param {string} category - 'HEALTH'|'ALERT'|'CRASH'|'RESTART'|'RECOVERY'
 * @param {string} message - 人类可读消息
 * @param {Object} meta - 额外字段（错误码、HTTP状态、堆栈等）
 */
function writeStructuredLog(level, category, message, meta = {}) {
  ensurePidDir();

  const entry = {
    '@timestamp': getLocalTime(true),
    level,
    category,
    message,
    host: os.hostname(),
    pid: process.pid,
    service: 'growth-dashboard-monitor',
    ...meta,
  };

  // 写入结构化日志（JSON Lines格式，每行一个JSON对象）
  try {
    fs.appendFileSync(ALERT_LOG, JSON.stringify(entry) + '\n');
  } catch {}
}

// ===== 告警通知系统 =====
// 支持：钉钉机器人 Webhook / SMTP 邮件 / 本地日志兜底
// 用法: sendAlert('BACKEND_CRASH', '后端进程崩溃', { error: 'EADDRINUSE', restartCount: 2 })

/**
 * 发送告警通知
 * @param {'BACKEND_CRASH'|'RESTART_EXHAUSTED'|'HEALTH_DOWN'|'RECOVERY_SUCCESS'|'RECOVERY_FAILED'} alertType 告警类型
 * @param {string} title 告警标题
 * @param {Object} details 附带详情（会包含在消息中）
 */
async function sendAlert(alertType, title, details = {}) {
  const now = Date.now();
  const lastTime = _alertState.lastAlertTime[alertType] || 0;
  
  // 冷却检查：同一类型告警在冷却期内不重复发送
  if (now - lastTime < ALERT_CONFIG.cooldownSec * 1000) {
    logDebug(`[ALERT] ${alertType} 在冷却中，跳过发送`);
    return;
  }
  
  _alertState.lastAlertTime[alertType] = now;
  _alertState.alertCount[alertType] = (_alertState.alertCount[alertType] || 0) + 1;
  _alertState.totalSent++;
  
  const ts = getLocalTime();
  const hostname = os.hostname();
  const pid = backendProcess ? backendProcess.pid : 'N/A';
  const alertNum = _alertState.alertCount[alertType];
  
  // 构建消息体
  const detailLines = Object.entries(details).map(([k, v]) => `  ${k}: ${v}`).join('\n');
  const message = `[GrowthDashboard 告警 #${_alertState.totalSent}]
时间: ${ts}
主机: ${hostname}
类型: ${alertType} (#${alertNum})
PID: ${pid}

${title}

详情:
${detailLines}
重启次数: ${backendRestartCount}/${MAX_BACKEND_RESTARTS}`;

  // 写入本地告警日志（始终执行，作为兜底）
  try {
    fs.appendFileSync(ALERT_LOG, `${ts} [${alertType}] ${title}\n${detailLines}\n\n`);
  } catch {}

  // NEW: Write structured version for monitoring aggregation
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
      channelsConfigured: [ALERT_CONFIG.dingtalk ? 'dingtalk' : null, ALERT_CONFIG.emailTo ? 'email' : null].filter(Boolean),
    }
  );
  
  logWarning(`\n${'='.repeat(50)}`);
  logWarning(`🚨 [ALERT] ${alertType}: ${title}`);
  if (detailLines) detailLines.split('\n').forEach(l => logWarning(l));
  logWarning(`${'='.repeat(50)}\n`);

  // 并行发送所有已配置的通知渠道
  const promises = [];
  
  // ---- 渠道1: 钉钉 Webhook ----
  if (ALERT_CONFIG.dingtalk) {
    promises.push(sendDingTalkAlert(title, alertType, details, hostname, ts));
  }
  
  // ---- 渠道2: SMTP 邮件 ----
  if (ALERT_CONFIG.emailTo && ALERT_CONFIG.smtpHost) {
    promises.push(sendEmailAlert(title, message));
  }

  // 等待所有渠道完成（不阻塞主流程）
  if (promises.length > 0) {
    Promise.allSettled(promises).then(results => {
      results.forEach((r, i) => {
        const channel = ALERT_CONFIG.dingtalk && i === 0 ? '钉钉' : '邮件';
        if (r.status === 'fulfilled') {
          logSuccess(`[ALERT] ✅ ${channel} 通知发送成功`);
        } else {
          logError(`[ALERT] ❌ ${channel} 通知发送失败: ${r.reason?.message || 'unknown'}`);
        }
      });
    });
  } else {
    logInfo('[ALERT] 未配置通知渠道（钉钉/邮件），仅记录到日志');
    logInfo('  启用钉钉: export DINGTALK_WEBHOOK="https://oapi.dingtalk.com/robot/send?access_token=xxx"');
    logInfo('  启用邮件: export ALERT_EMAIL_TO="admin@example.com" SMTP_HOST="smtp.example.com"');
  }
}

/**
 * 钉钉机器人 Webhook 通知
 * 文档: https://open.dingtalk.com/document/orgapp/custom-robots-send-group-messages
 */
async function sendDingTalkAlert(title, alertType, details, hostname, ts) {
  const http = require('http');
  const url = new URL(ALERT_CONFIG.dingtalk);
  
  // 根据严重程度选择颜色
  const severityColors = {
    BACKEND_CRASH: 'FF0000',      // 红 - 进程崩溃
    RESTART_EXHAUSTED: 'FF0000',   // 红 - 重启耗尽（最严重）
    HEALTH_DOWN: 'FFAA00',         // 橙 - 健康检查失败
    RECOVERY_FAILED: 'FF4400',     // 红橙 - 恢复失败
    RECOVERY_SUCCESS: '00BB00',    // 绿 - 恢复成功
  };
  const color = severityColors[alertType] || 'FF8800';

  // 构建钉钉 Markdown 消息
  const detailMd = Object.entries(details).map(([k, v]) => `- **${k}**: \`${v}\``).join('\n');
  const body = JSON.stringify({
    msgtype: 'markdown',
    markdown: {
      title: `🚨 GrowthDashboard: ${title}`,
      text: `### 🚨 GrowthDashboard 系统告警\n\n` +
        `| 项目 | 内容 |\n|------|------|\n` +
        `| **告警** | ${title} |\n` +
        `| **类型** | \`${alertType}\` |\n` +
        `| **主机** | \`${hostname}\` |\n` +
        `| **时间** | ${ts} |\n` +
        `| **重启** | ${backendRestartCount}/${MAX_BACKEND_RESTARTS} |\n\n` +
        `#### 详情\n${detailMd}\n\n` +
        `> 来自 GrowthDashboard 自动监控`,
    },
  });

  return new Promise((resolve, reject) => {
    const req = http.request(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(body) },
    }, (res) => {
      let data = '';
      res.on('data', chunk => data += chunk);
      res.on('end', () => {
        if (res.statusCode === 200) {
          resolve(data);
        } else {
          reject(new Error(`钉钉返回 HTTP ${res.statusCode}: ${data}`));
        }
      });
    });
    req.on('error', reject);
    req.setTimeout(10000, () => { req.destroy(); reject(new Error('钉钉请求超时')); });
    req.write(body);
    req.end();
  });
}

/**
 * SMTP 邮件通知（纯 Node.js 实现，无需额外依赖）
 * 包含自动重试机制：认证失败时最多重试3次
 */
async function sendEmailAlert(title, messageBody) {
  const MAX_SMTP_RETRIES = 3;
  const SMTP_RETRY_DELAY_MS = 2000;

  let lastError;

  for (let attempt = 1; attempt <= MAX_SMTP_RETRIES; attempt++) {
    try {
      return await _smtpSendOnce(title, messageBody, attempt);
    } catch (err) {
      lastError = err;
      const isAuthError = err.message && (
        err.message.includes('535') ||   // Authentication failed
        err.message.includes('530') ||   // Authentication required
        err.message.includes('534') ||   // Policy violation
        err.message.includes('5.7.') ||  // Common SMTP auth error prefix
        err.message.includes('AUTH') ||
        err.message.includes('login')
      );

      if (isAuthError && attempt < MAX_SMTP_RETRIES) {
        logWarning(`[SMTP] 认证失败 (${attempt}/${MAX_SMTP_RETRIES})，${SMTP_RETRY_DELAY_MS}ms 后重试...`);
        await new Promise(r => setTimeout(r, SMTP_RETRY_DELAY_MS));
      } else if (attempt < MAX_SMTP_RETRIES) {
        logWarning(`[SMTP] 发送失败 (${attempt}/${MAX_SMTP_RETRIES}): ${err.message}，重试...`);
        await new Promise(r => setTimeout(r, SMTP_RETRY_DELAY_MS));
      } else {
        break;
      }
    }
  }

  throw lastError;
}

/**
 * 单次 SMTP 发送尝试
 */
function _smtpSendOnce(title, messageBody, attemptNumber) {
  const net = require('net');

  return new Promise((resolve, reject) => {
    const socket = net.createConnection(ALERT_CONFIG.smtpPort, ALERT_CONFIG.smtpHost, () => {
      let step = 0;
      const steps = [
        () => socket.write(`EHLO ${os.hostname()}\r\n`),
        () => socket.write(`AUTH LOGIN\r\n`),
        () => socket.write(Buffer.from(ALERT_CONFIG.smtpUser).toString('base64') + '\r\n'),
        () => socket.write(Buffer.from(ALERT_CONFIG.smtpPass).toString('base64') + '\r\n'),
        () => socket.write(`MAIL FROM:<${ALERT_CONFIG.smtpFrom}>\r\n`),
        () => socket.write(`RCPT TO:<${ALERT_CONFIG.emailTo}>\r\n`),
        () => socket.write('DATA\r\n'),
        () => {
          const subject = `=?UTF-8?B?${Buffer.from('🚨 ' + title).toString('base64')}?=`;
          const email = [
            `From: "GrowthDashboard Monitor" <${ALERT_CONFIG.smtpFrom}>`,
            `To: <${ALERT_CONFIG.emailTo}>`,
            `Subject: ${subject}`,
            `Content-Type: text/plain; charset=utf-8`,
            `Date: ${new Date().toUTCString()}`,
            `X-Priority: 1`,
            '',
            messageBody,
            '.',
            '',
          ].join('\r\n');
          socket.write(email);
        },
        () => socket.write('QUIT\r\n'),
      ];

      let buffer = '';

      socket.on('data', (data) => {
        buffer += data.toString();

        if (!buffer.includes('\n')) return;

        const code = buffer.substring(0, 3);
        buffer = '';

        if (code.startsWith('4') || code.startsWith('5')) {
          socket.destroy();
          reject(new Error(`SMTP 错误 ${code}`));
          return;
        }

        if (step < steps.length) {
          steps[step++]();
        } else {
          socket.destroy();
          resolve(true);
        }
      });
    });

    socket.setTimeout(15000, () => {
      socket.destroy();
      reject(new Error(`SMTP 连接超时 (attempt ${attemptNumber})`));
    });

    socket.on('error', (err) => {
      reject(new Error(`SMTP 连接失败 (attempt ${attemptNumber}): ${err.message}`));
    });
  });
}

let backendRestartCount = 0;
const MAX_BACKEND_RESTARTS = 3;
let backendProcess = null;
let isShuttingDown = false;
let lastBackendError = null;
let lastBackendStack = null;

function checkPort(port, serviceName) {
  const net = require('net');

  return new Promise((resolve) => {
    logDebug(`  ${COLORS.DIM}│${COLORS.RESET} ${COLORS.CYAN}探测${COLORS.RESET}: ${port} (${serviceName})`);
    const startTime = Date.now();
    const server = net.createServer();

    server.once('error', (err) => {
      const elapsed = Date.now() - startTime;
      if (err.code === 'EADDRINUSE') {
        logError(`❌ 端口 ${port} 已被占用 (${serviceName}), 探测耗时 ${elapsed}ms`);

        // 尝试多种方式定位占用进程
        const findCommands = [
          `lsof -i :${port} 2>/dev/null | head -10`,
          `ss -tlnp 2>/dev/null | grep ':${port} ' | head -5`,
          `fuser ${port}/tcp 2>/dev/null | head -3`,
          `netstat -tlnp 2>/dev/null | grep ':${port} ' | head -5`,
        ];

        for (const cmd of findCommands) {
          try {
            const result = execSync(cmd, { encoding: 'utf-8' });
            if (result.trim()) {
              const cmdName = cmd.split(' ')[0];
              logDebug(`  ${COLORS.DIM}│${COLORS.RESET} ${COLORS.YELLOW}占用详情 (${cmdName})${COLORS.RESET}:`);
              result.split('\n').filter(l => l.trim()).forEach(l => {
                logDebug(`     ${l}`);
              });
              break;
            }
          } catch {}
        }

        logDebug(`  ${COLORS.DIM}│${COLORS.RESET} 终止命令: ${COLORS.CYAN}kill $(lsof -t -i :${port})${COLORS.RESET}`);
        logDebug(`  ${COLORS.DIM}│${COLORS.RESET} 强制终止: ${COLORS.CYAN}kill -9 $(lsof -t -i :${port})${COLORS.RESET}`);
        writeStartupLog('ERROR', `端口 ${port} 被占用 (${serviceName})`, { port, service: serviceName, errorCode: 'EADDRINUSE' });
        resolve(false);
      } else {
        logWarning(`⚠️  端口 ${port} 检测异常: ${err.message} (${err.code}), 假设可用`);
        writeStartupLog('WARN', `端口 ${port} 检测异常`, { port, service: serviceName, error: err.message, code: err.code });
        resolve(true);
      }
    });

    server.once('listening', () => {
      const elapsed = Date.now() - startTime;
      server.close();
      logDebug(`  ${COLORS.DIM}│${COLORS.RESET} ${COLORS.GREEN}✓${COLORS.RESET} 端口 ${port} 可用 (${serviceName}, ${elapsed}ms)`);
      writeStartupLog('OK', `端口 ${port} 可用 (${serviceName})`, { port, service: serviceName, elapsedMs: elapsed });
      resolve(true);
    });

    server.listen(port);
  });
}

async function checkPorts() {
  logStep('PORTS', '检查端口占用...');
  logSeparator();

  const backendPort = 3000;
  const frontendPort = 5173;
  const portsToCheck = [
    { port: backendPort, name: '后端' },
    { port: frontendPort, name: '前端' },
  ];

  logKV('目标端口数', String(portsToCheck.length), 'INFO');
  logKV('后端端口', String(backendPort), 'INFO');
  logKV('前端端口', String(frontendPort), 'INFO');

  const results = {};
  for (const { port, name } of portsToCheck) {
    logDebug(`  ${COLORS.DIM}├─ ${name} (${port})${COLORS.RESET}`);
    results[port] = await checkPort(port, name);
  }

  const allOk = Object.values(results).every(Boolean);
  logSeparator();

  if (allOk) {
    logSuccess('✅ 端口检查通过 (后端 3000, 前端 5173 全部可用)');
    return true;
  } else {
    logError('❌ 端口检查失败，请先释放被占用的端口');
    Object.entries(results).forEach(([port, ok]) => {
      if (!ok) {
        logError(`   • 端口 ${port} 被占用`);
        logInfo(`     终止命令: ${COLORS.CYAN}kill $(lsof -t -i :${port})${COLORS.RESET}`);
      }
    });
    logError('   解决方案:');
    logError('   1) 找到占用进程并停止: lsof -i :3000');
    logError('   2) 或修改端口: 后端 PORT=3001, 前端 vite --port 5174');
    logError('   3) 或使用 stop-all 脚本清理残留: stop-all');
    return false;
  }
}

function checkEnvironment() {
  logStep('ENV', '检查运行环境...');
  logSeparator();

  const nodeVersion = process.version;
  const npmVersion = execSync('npm --version', { encoding: 'utf-8' }).trim();
  const platform = os.platform();
  const arch = os.arch();
  const cwd = process.cwd();
  const homedir = os.homedir();
  const tmpdir = os.tmpdir();
  const totalMem = (os.totalmem() / 1024 / 1024 / 1024).toFixed(2);
  const freeMem = (os.freemem() / 1024 / 1024 / 1024).toFixed(2);
  const cpus = os.cpus();
  const shell = process.env.SHELL || 'unknown';
  const user = process.env.USER || process.env.USERNAME || 'unknown';
  const uid = process.getuid ? process.getuid() : 'N/A';
  const pathEnv = (process.env.PATH || '').split(':').filter(Boolean);
  const nodeEnv = process.env.NODE_ENV || '未设置';

  logKV('启动会话ID', SESSION_ID, 'INFO');
  logKV('Node.js', nodeVersion, 'INFO');
  logKV('npm', npmVersion, 'INFO');
  logKV('平台', `${platform} (${arch})`, 'INFO');
  logKV('主机名', os.hostname(), 'INFO');
  logKV('当前用户', `${user} (uid=${uid})`, 'INFO');
  logKV('Shell', shell, 'INFO');
  logKV('NODE_ENV', nodeEnv, 'INFO');
  logKV('用户工作目录', cwd, 'INFO');
  logKV('项目根目录', PROJECT_ROOT, 'INFO');
  logKV('HOME 目录', homedir, 'INFO');
  logKV('临时目录', tmpdir, 'INFO');
  logKV('PID 目录', PID_DIR, 'INFO');
  logKV('启动日志', STARTUP_LOG, 'INFO');
  logKV('本地 IP', LOCAL_IP, 'INFO');
  logKV('内存', `${freeMem}GB 可用 / ${totalMem}GB 总计`, 'INFO');
  logKV('CPU', `${cpus[0]?.model || 'unknown'} × ${cpus.length}核`, 'INFO');
  logKV('PATH 条目数', String(pathEnv.length), 'DEBUG');
  if (pathEnv.length <= 5) {
    pathEnv.forEach(p => logKV('  └─', p, 'DEBUG'));
  } else {
    logKV('  └─ 前3项', pathEnv.slice(0, 3).join(':'), 'DEBUG');
  }

  // 环境变量相关
  const envVars = ['PID_DIR', 'DINGTALK_WEBHOOK', 'ALERT_COOLDOWN', 'SMTP_HOST', 'SMTP_TO', 'NO_LOG_FILE'];
  logDebug(`  ${COLORS.DIM}│${COLORS.RESET} ${COLORS.CYAN}关键环境变量${COLORS.RESET}:`);
  envVars.forEach(v => {
    const v_ = process.env[v];
    if (v_) {
      // 敏感信息脱敏
      const masked = /PASS|TOKEN|SECRET|KEY|WEBHOOK/i.test(v)
        ? `${v_.slice(0, 4)}***(${v_.length}字符)`
        : v_;
      logKV(`    ${v}`, masked, 'DEBUG');
    } else {
      logKV(`    ${v}`, `${COLORS.DIM}(未设置,使用默认值)${COLORS.RESET}`, 'DEBUG');
    }
  });

  // 关键工具检测
  logDebug(`  ${COLORS.DIM}│${COLORS.RESET} ${COLORS.CYAN}系统工具可用性${COLORS.RESET}:`);
  const tools = ['lsof', 'ss', 'netstat', 'fuser', 'curl', 'git'];
  tools.forEach(t => {
    try {
      const which = execSync(`command -v ${t} 2>/dev/null`, { encoding: 'utf-8' }).trim();
      logKV(`    ${t}`, which || 'NOT FOUND', 'DEBUG');
    } catch {
      logKV(`    ${t}`, `${COLORS.DIM}NOT FOUND${COLORS.RESET}`, 'DEBUG');
    }
  });

  logSeparator();

  const nodeMajor = parseInt(nodeVersion.slice(1).split('.')[0]);
  const nodeMinor = parseInt(nodeVersion.slice(1).split('.')[1]);
  logKV('Node 主版本', String(nodeMajor), 'DEBUG');
  logKV('Node 次版本', String(nodeMinor), 'DEBUG');
  logKV('Node 要求', '>= 18.0.0', 'DEBUG');

  if (nodeMajor < 18) {
    logError(`❌ [分支: Node 版本检查] 检测到不兼容版本`);
    logError(`   当前版本: ${nodeVersion}`);
    logError(`   要求版本: >= 18.0.0`);
    logError(`   决策: ❌ 终止启动`);
    logError(`   解决方案:`);
    logError(`   1) 使用 nvm 升级: nvm install 18 && nvm use 18`);
    logError(`   2) 或访问 https://nodejs.org/ 下载最新 LTS`);
    logError(`   3) 或使用包管理器: brew install node@18 / apt install nodejs`);
    return false;
  }
  logInfo(`   ${COLORS.DIM}│${COLORS.RESET} ${COLORS.GREEN}✓${COLORS.RESET} [分支: Node 版本检查] ${nodeVersion} 满足要求 → 通过`);

  // 检查 Node 可执行路径是否在 PATH 中
  const nodeInPath = pathEnv.some(p => {
    try {
      return fs.existsSync(path.join(p, 'node'));
    } catch { return false; }
  });
  logKV('node 在 PATH 中', nodeInPath ? '是' : '否 (使用绝对路径启动)', 'DEBUG');

  // 检查磁盘空间
  try {
    const df = execSync(`df -k ${cwd} 2>/dev/null | tail -1`, { encoding: 'utf-8' });
    const parts = df.trim().split(/\s+/);
    if (parts.length >= 4) {
      const used = parts[4];
      const availBytes = parseInt(parts[3], 10);
      const avail = (availBytes / 1024 / 1024).toFixed(2);
      logKV('磁盘可用', `${avail}GB (已用 ${used})`, 'INFO');
      if (availBytes < 500 * 1024 * 1024) {  // < 500MB
        logWarning(`⚠️  [分支: 磁盘空间检查] 空间不足 (<500MB)，可能影响编译`);
        logWarning(`   决策: ⚠️  继续启动但建议清理`);
      } else {
        logInfo(`   ${COLORS.DIM}│${COLORS.RESET} ${COLORS.GREEN}✓${COLORS.RESET} [分支: 磁盘空间检查] ${avail}GB 充足 → 通过`);
      }
    } else {
      logDebug(`  ${COLORS.DIM}│${COLORS.RESET} [分支: 磁盘空间检查] df 输出格式异常，跳过检查`);
    }
  } catch (dfErr) {
    logDebug(`  ${COLORS.DIM}│${COLORS.RESET} [分支: 磁盘空间检查] df 命令失败: ${dfErr.message}，跳过`);
  }

  logSuccess(`✅ 环境检查通过 (Node ${nodeVersion}, npm ${npmVersion}, ${platform})`);
  return true;
}

function checkFiles() {
  logStep('FILES', '检查项目文件...');
  logSeparator();

  const requiredFiles = [
    { path: './package.json', desc: '前端配置', critical: true },
    { path: './server/package.json', desc: '后端配置', critical: true },
    { path: './server/prisma/schema.prisma', desc: '数据库模型', critical: true },
    { path: './server/.env', desc: '后端环境变量', critical: true },
    { path: './vite.config.ts', desc: 'Vite 配置', critical: true },
  ];

  const optionalFiles = [
    { path: './tsconfig.json', desc: '前端 TS 配置' },
    { path: './server/tsconfig.json', desc: '后端 TS 配置' },
    { path: './node_modules', desc: '前端依赖目录' },
    { path: './server/node_modules', desc: '后端依赖目录' },
    { path: './server/dist', desc: '后端编译产物' },
  ];

  let allExist = true;
  let missingCritical = [];

  logDebug(`  ${COLORS.DIM}├─ 关键文件${COLORS.RESET}:`);
  for (const file of requiredFiles) {
    const fullPath = path.join(PROJECT_ROOT, file.path);
    if (fs.existsSync(fullPath)) {
      const stat = fs.statSync(fullPath);
      const mtime = stat.mtime.toLocaleString('zh-CN');
      const mode = (stat.mode & 0o777).toString(8);
      logKV(`    ✓ ${file.path}`, `${(stat.size / 1024).toFixed(2)}KB, 权限 ${mode}, 修改于 ${mtime}`, 'DEBUG');
    } else {
      logError(`  ${COLORS.DIM}│${COLORS.RESET} ✗ ${file.path} ${COLORS.DIM}(${file.desc})${COLORS.RESET} ${COLORS.RED}- 不存在${COLORS.RESET}`);
      if (file.critical) {
        missingCritical.push(file);
        logDebug(`  ${COLORS.DIM}│${COLORS.RESET}   ${COLORS.YELLOW}→ 已加入缺失关键文件列表 (当前: ${missingCritical.length})${COLORS.RESET}`);
      }
      allExist = false;
    }
  }

  // 关键文件检查汇总分支
  if (missingCritical.length > 0) {
    logError(`❌ [分支: 关键文件检查] 缺失 ${missingCritical.length} 个关键文件`);
    logError(`   决策: ❌ 终止启动 (项目结构不完整)`);
  } else {
    logInfo(`   ${COLORS.DIM}│${COLORS.RESET} ${COLORS.GREEN}✓${COLORS.RESET} [分支: 关键文件检查] 全部 ${requiredFiles.length} 个关键文件存在 → 通过`);
  }

  logDebug(`  ${COLORS.DIM}├─ 可选文件${COLORS.RESET}:`);
  let missingOptional = [];
  for (const file of optionalFiles) {
    const fullPath = path.join(PROJECT_ROOT, file.path);
    if (fs.existsSync(fullPath)) {
      const stat = fs.statSync(fullPath);
      const type = stat.isDirectory() ? '目录' : '文件';
      logKV(`    ○ ${file.path}`, `${type} (${type === '目录' ? '存在' : (stat.size / 1024).toFixed(2) + 'KB'})`, 'DEBUG');
    } else {
      logKV(`    ○ ${file.path}`, `${COLORS.DIM}不存在 (${file.desc})${COLORS.RESET}`, 'DEBUG');
      missingOptional.push(file);
    }
  }

  // 关键可选文件分支
  if (missingOptional.some(f => f.path === './node_modules')) {
    logWarning(`⚠️  [分支: 前端依赖] node_modules 缺失，前端无法启动`);
    logWarning(`   决策: ❌ 前端启动会在步骤 7 失败`);
    logWarning(`   解决方案: cd ${path.relative(process.cwd(), PROJECT_ROOT) || '.'} && npm install`);
  } else {
    logInfo(`   ${COLORS.DIM}│${COLORS.RESET} ${COLORS.GREEN}✓${COLORS.RESET} [分支: 前端依赖] node_modules 存在`);
  }
  if (missingOptional.some(f => f.path === './server/node_modules')) {
    logWarning(`⚠️  [分支: 后端依赖] server/node_modules 缺失`);
    logWarning(`   决策: ❌ 后端启动会失败 (Cannot find module)`);
    logWarning(`   解决方案: cd server && npm install`);
  } else {
    logInfo(`   ${COLORS.DIM}│${COLORS.RESET} ${COLORS.GREEN}✓${COLORS.RESET} [分支: 后端依赖] server/node_modules 存在`);
  }
  if (missingOptional.some(f => f.path === './server/dist')) {
    logInfo(`   ${COLORS.DIM}│${COLORS.RESET} ${COLORS.YELLOW}ⓘ${COLORS.RESET} [分支: 编译产物] server/dist 不存在 → 将触发自动编译`);
  } else {
    logInfo(`   ${COLORS.DIM}│${COLORS.RESET} ${COLORS.GREEN}✓${COLORS.RESET} [分支: 编译产物] server/dist 存在 → 跳过编译`);
  }

  // .env 详细校验
  const envFilePath = path.join(PROJECT_ROOT, 'server', '.env');
  if (fs.existsSync(envFilePath)) {
    logDebug(`  ${COLORS.DIM}├─ .env 配置检查${COLORS.RESET}:`);
    const envContent = fs.readFileSync(envFilePath, 'utf-8');
    const envLines = envContent.split('\n').filter(l => l.trim() && !l.startsWith('#'));
    const envKeys = envLines.map(l => l.split('=')[0].trim()).filter(Boolean);

    logKV(`    总条目数`, String(envKeys.length), 'DEBUG');

    const requiredKeys = ['JWT_SECRET', 'DATABASE_URL'];
    const recommendedKeys = ['PORT', 'NODE_ENV', 'CORS_ORIGIN', 'LOG_LEVEL'];
    let missingRequiredKeys = [];

    for (const k of requiredKeys) {
      const has = envContent.includes(k);
      const value = envContent.match(new RegExp(`^${k}=(.*)$`, 'm'))?.[1];
      if (has) {
        // 脱敏显示
        const display = /SECRET|PASS|KEY|TOKEN/i.test(k) && value
          ? `${value.slice(0, 4)}***(${value.length}字符)`
          : value || '(空)';
        logKV(`    ✓ ${k}`, display, 'DEBUG');
      } else {
        logError(`  ${COLORS.DIM}│${COLORS.RESET} ✗ ${k} ${COLORS.RED}- 缺失 (必需)${COLORS.RESET}`);
        missingRequiredKeys.push(k);
      }
    }

    if (missingRequiredKeys.length > 0) {
      logError(`❌ [分支: .env 必需 key] 缺失 ${missingRequiredKeys.length} 个: ${missingRequiredKeys.join(', ')}`);
      logError(`   决策: ❌ 后端启动会失败 (配置不完整)`);
      logError(`   解决方案: 在 server/.env 中补全上述变量`);
    } else {
      logInfo(`   ${COLORS.DIM}│${COLORS.RESET} ${COLORS.GREEN}✓${COLORS.RESET} [分支: .env 必需 key] JWT_SECRET + DATABASE_URL 均已配置`);
    }

    for (const k of recommendedKeys) {
      const has = envContent.includes(k);
      if (has) {
        const value = envContent.match(new RegExp(`^${k}=(.*)$`, 'm'))?.[1];
        logKV(`    ○ ${k}`, value || '(空)', 'DEBUG');
      } else {
        logKV(`    ○ ${k}`, `${COLORS.DIM}未设置 (使用代码默认)${COLORS.RESET}`, 'DEBUG');
      }
    }

    // 安全检查
    const jwtLine = envContent.match(/^JWT_SECRET=.+$/m)?.[0];
    if (jwtLine && (jwtLine.includes('change-me') || jwtLine.includes('CHANGE_ME') || jwtLine.endsWith('='))) {
      logWarning(`⚠️  [分支: JWT 密钥安全检查] 检测到默认值/占位符`);
      logWarning(`   当前: ${jwtLine.slice(0, 30)}...`);
      logWarning(`   决策: ⚠️  继续启动但生产环境不安全`);
      logWarning(`   建议: 用 openssl rand -base64 32 生成强随机密钥`);
    } else {
      logInfo(`   ${COLORS.DIM}│${COLORS.RESET} ${COLORS.GREEN}✓${COLORS.RESET} [分支: JWT 密钥安全检查] 通过`);
    }
  } else {
    logError(`  ${COLORS.DIM}│${COLORS.RESET} ✗ server/.env ${COLORS.RED}- 不存在 (必需)${COLORS.RESET}`);
    logError(`   解决方案: cp server/.env.example server/.env`);
    logError(`   决策: ❌ 后端启动会失败`);
  }

  logSeparator();

  if (missingCritical.length > 0) {
    logError(`❌ 缺失 ${missingCritical.length} 个关键文件，无法启动:`);
    missingCritical.forEach(f => logError(`   • ${f.path} (${f.desc})`));
    logError(`   建议: 检查项目结构或重新克隆仓库`);
    return false;
  }

  if (allExist) {
    logSuccess('✅ 项目文件检查通过');
  } else {
    logWarning('⚠️  部分可选文件缺失，可能影响启动');
  }

  return allExist;
}

function checkDatabase() {
  logStep('DB', '检查数据库...');
  logSeparator();

  const dbDir = path.join(PROJECT_ROOT, 'server', 'data');
  const dbPath = path.join(dbDir, 'dev.db');
  const dbJournal = path.join(dbDir, 'dev.db-journal');
  const dbWal = path.join(dbDir, 'dev.db-wal');
  const dbShm = path.join(dbDir, 'dev.db-shm');
  const migrationsDir = path.join(PROJECT_ROOT, 'server', 'prisma', 'migrations');

  logKV('数据目录', dbDir, 'INFO');
  logKV('数据库文件', dbPath, 'INFO');
  logKV('迁移目录', migrationsDir, 'INFO');

  if (!fs.existsSync(dbDir)) {
    logDebug(`  ${COLORS.DIM}│${COLORS.RESET} ${COLORS.YELLOW}数据目录不存在${COLORS.RESET}，将自动创建`);
  } else {
    logDebug(`  ${COLORS.DIM}│${COLORS.RESET} 数据目录已存在`);
  }

  if (fs.existsSync(dbPath)) {
    const stat = fs.statSync(dbPath);
    const mtime = stat.mtime.toLocaleString('zh-CN');
    logKV('数据库大小', `${(stat.size / 1024).toFixed(2)}KB`, 'INFO');
    logKV('修改时间', mtime, 'DEBUG');

    // 检查 WAL/SHM 文件（WAL 模式时会有）
    if (fs.existsSync(dbWal)) {
      const walStat = fs.statSync(dbWal);
      logKV('WAL 文件', `${(walStat.size / 1024).toFixed(2)}KB (WAL 模式)`, 'DEBUG');
    }
    if (fs.existsSync(dbShm)) {
      const shmStat = fs.statSync(dbShm);
      logKV('SHM 文件', `${(shmStat.size / 1024).toFixed(2)}KB`, 'DEBUG');
    }
    if (fs.existsSync(dbJournal)) {
      const jStat = fs.statSync(dbJournal);
      logKV('Journal 文件', `${(jStat.size / 1024).toFixed(2)}KB`, 'DEBUG');
    }

    // SQLite 头校验
    try {
      const fd = fs.openSync(dbPath, 'r');
      const header = Buffer.alloc(16);
      fs.readSync(fd, header, 0, 16, 0);
      fs.closeSync(fd);
      const magic = header.toString('utf-8', 0, 15);
      if (magic.startsWith('SQLite format 3')) {
        logInfo(`   ${COLORS.DIM}│${COLORS.RESET} ${COLORS.GREEN}✓${COLORS.RESET} [分支: SQLite 头校验] 通过 (v3)`);
      } else {
        logError(`❌ [分支: SQLite 头校验] 数据库文件可能已损坏`);
        logError(`   当前 header: ${magic.slice(0, 10)}...`);
        logError(`   期望 header: SQLite format 3...`);
        logError(`   决策: ❌ 终止启动 (数据库不可信)`);
        logError(`   解决方案:`);
        logError(`   1) 备份当前: cp ${path.relative(PROJECT_ROOT, dbPath)} ${path.relative(PROJECT_ROOT, dbPath)}.bak`);
        logError(`   2) 删除损坏文件: rm ${path.relative(PROJECT_ROOT, dbPath)}`);
        logError(`   3) 重启自动重新创建并迁移`);
        return false;
      }
    } catch (e) {
      logWarning(`⚠️  [分支: SQLite 头校验] 无法读取 header: ${e.message}`);
      logWarning(`   决策: ⚠️  跳过校验继续启动`);
    }

    // 检查迁移历史
    if (fs.existsSync(migrationsDir)) {
      const migrations = fs.readdirSync(migrationsDir).filter(d => /^\d{14}_/.test(d));
      logKV('迁移记录数', String(migrations.length), 'INFO');
      if (migrations.length > 0) {
        const latest = migrations.sort().reverse()[0];
        logKV('最新迁移', latest, 'DEBUG');
        logInfo(`   ${COLORS.DIM}│${COLORS.RESET} ${COLORS.GREEN}✓${COLORS.RESET} [分支: 迁移历史] 已应用 ${migrations.length} 个迁移`);
      } else {
        logInfo(`   ${COLORS.DIM}│${COLORS.RESET} ${COLORS.YELLOW}ⓘ${COLORS.RESET} [分支: 迁移历史] 目录存在但无迁移记录`);
      }
    } else {
      logInfo(`   ${COLORS.DIM}│${COLORS.RESET} ${COLORS.YELLOW}ⓘ${COLORS.RESET} [分支: 迁移历史] 无迁移目录 (首次启动或 Prisma 未初始化)`);
    }

    // 数据库大小异常分支
    if (stat.size < 1024) {
      logWarning(`⚠️  [分支: 数据库大小] 数据库文件过小 (${stat.size} bytes)`);
      logWarning(`   决策: ⚠️  可能未初始化表结构，继续启动但 Prisma 会执行迁移`);
    } else {
      logInfo(`   ${COLORS.DIM}│${COLORS.RESET} ${COLORS.GREEN}✓${COLORS.RESET} [分支: 数据库大小] ${(stat.size / 1024).toFixed(2)}KB 正常`);
    }

    logSuccess(`✅ 数据库文件存在 (${(stat.size / 1024).toFixed(2)}KB)`);
    return true;
  } else {
    logWarning(`⚠️  [分支: 数据库存在性] 数据库文件不存在`);
    logInfo(`   决策: ⚠️  继续启动，Prisma 会在首次运行时执行 db push / migrate`);
    logInfo(`   预期路径: ${dbPath}`);
    logInfo(`   如长时间未自动创建，请检查:`);
    logInfo(`     - server/.env 中 DATABASE_URL 是否正确`);
    logInfo(`     - 写入权限: ${dbDir} (当前 uid=${process.getuid ? process.getuid() : 'N/A'})`);
    return false;
  }
}

async function checkAndBuildBackend() {
  logStep('BUILD', '检查后端编译状态...');
  logSeparator();

  const distPath = path.join(PROJECT_ROOT, 'server', 'dist', 'index.js');
  const distDir = path.join(PROJECT_ROOT, 'server', 'dist');
  const tsconfigPath = path.join(PROJECT_ROOT, 'server', 'tsconfig.json');
  const srcEntry = path.join(PROJECT_ROOT, 'server', 'src', 'index.ts');
  const serverDir = path.join(PROJECT_ROOT, 'server');

  logKV('编译输出', path.relative(PROJECT_ROOT, distPath), 'INFO');
  logKV('TS 配置', path.relative(PROJECT_ROOT, tsconfigPath), 'INFO');
  logKV('源入口', path.relative(PROJECT_ROOT, srcEntry), 'INFO');
  logKV('工作目录', serverDir, 'DEBUG');

  // 读取 tsconfig 信息
  if (fs.existsSync(tsconfigPath)) {
    try {
      const tsconfig = JSON.parse(fs.readFileSync(tsconfigPath, 'utf-8'));
      logKV('  target', String(tsconfig.compilerOptions?.target || '默认'), 'DEBUG');
      logKV('  module', String(tsconfig.compilerOptions?.module || '默认'), 'DEBUG');
      logKV('  outDir', String(tsconfig.compilerOptions?.outDir || './dist'), 'DEBUG');
      logKV('  strict', String(tsconfig.compilerOptions?.strict ?? false), 'DEBUG');
    } catch (e) {
      logWarning(`  ${COLORS.DIM}│${COLORS.RESET} tsconfig.json 解析失败: ${e.message}`);
    }
  } else {
    logWarning(`⚠️  缺少 ${tsconfigPath}，无法编译 TypeScript`);
  }

  // 检查源文件
  if (fs.existsSync(srcEntry)) {
    const stat = fs.statSync(srcEntry);
    logKV('  源文件大小', `${(stat.size / 1024).toFixed(2)}KB, 修改于 ${stat.mtime.toLocaleString('zh-CN')}`, 'DEBUG');
  } else {
    logError(`❌ [分支: 源文件检查] 源文件不存在: ${srcEntry}`);
    logError(`   决策: ❌ 无法编译，终止启动`);
    logError(`   排查方向:`);
    logError(`   1) 确认是 git clone 完整克隆 (含 server/src/ 目录)`);
    logError(`   2) 检查 .gitignore 是否误将 src/ 排除`);
    logError(`   3) 从备份恢复 src/index.ts`);
    throw new Error(`Missing source entry: ${srcEntry}`);
  }

  // 决策点: 是否需要编译
  if (!fs.existsSync(distPath)) {
    logInfo(`   ${COLORS.DIM}│${COLORS.RESET} ${COLORS.YELLOW}ⓘ${COLORS.RESET} [分支: 编译决策] dist 不存在 → ${COLORS.YELLOW}触发自动编译${COLORS.RESET}`);
    logInfo(`📦 运行: npm run build (in server/)`);
    logDebug(`  工作目录: ${serverDir}`);

    const buildStartTime = Date.now();
    logDebug(`  ${COLORS.DIM}│${COLORS.RESET} ${COLORS.CYAN}编译开始${COLORS.RESET}: ${getLocalTime(true)}`);

    return new Promise((resolve, reject) => {
      const build = exec('npm run build', { cwd: './server' }, (error, _stdout, stderr) => {
        const buildTime = Date.now() - buildStartTime;
        logDebug(`  ${COLORS.DIM}│${COLORS.RESET} ${COLORS.CYAN}编译结束${COLORS.RESET}: 耗时 ${buildTime}ms`);

        if (error) {
          logError(`❌ [分支: 编译结果] 后端编译失败 (${buildTime}ms)`);
          logError(`   错误: ${error.message}`);
          logError(`   退出码: ${error.code || 'N/A'}`);
          logError(`   决策: ❌ 终止启动`);
          if (stderr) {
            logError(`   详情 (前 1000 字符):`);
            logError(`   ${'─'.repeat(60)}`);
            stderr.slice(0, 1000).split('\n').forEach(line => {
              logError(`     ${line}`);
            });
            logError(`   ${'─'.repeat(60)}`);
          }
          logError(`   排查建议:`);
          logError(`   1. 手动运行: cd server && npm run build`);
          logError(`   2. 检查 TypeScript 类型错误 (通常是 TS2xxx 错误码)`);
          logError(`   3. 删除 dist 目录后重试: rm -rf server/dist`);
          logError(`   4. 重新安装依赖: cd server && rm -rf node_modules && npm install`);
          writeStartupLog('ERROR', '后端编译失败', { error: error.message, stderr: stderr?.slice(0, 500), buildTimeMs: buildTime });
          reject(error);
          return;
        }

        logSuccess(`✅ [分支: 编译结果] 后端编译成功 (${buildTime}ms)`);

        if (fs.existsSync(distPath)) {
          const stat = fs.statSync(distPath);
          logKV('输出文件', `${path.relative(PROJECT_ROOT, distPath)} (${stat.size} bytes)`, 'DEBUG');
        } else {
          logWarning(`⚠️  [分支: 产物验证] 编译声称成功但未找到 ${path.relative(PROJECT_ROOT, distPath)}`);
          logWarning(`   决策: ⚠️  继续启动但很可能失败`);
        }

        if (fs.existsSync(distDir)) {
          const files = fs.readdirSync(distDir);
          logKV('dist 文件数', String(files.length), 'DEBUG');
          if (files.length <= 20) {
            files.forEach(f => {
              const fStat = fs.statSync(path.join(distDir, f));
              logKV(`  └─ ${f}`, fStat.isDirectory() ? '目录' : `${(fStat.size / 1024).toFixed(2)}KB`, 'DEBUG');
            });
          }
        }

        writeStartupLog('OK', '后端编译成功', { buildTimeMs: buildTime, outputSize: fs.statSync(distPath).size });
        resolve();
      });

      // 编译过程中实时日志捕获
      build.stdout.on('data', (data) => {
        const lines = data.toString().split('\n').filter(l => l.trim());
        lines.forEach(line => {
          if (line.match(/error\s+TS\d+/i) || line.toLowerCase().includes('error')) {
            logError(`  [tsc] ${line}`);
          } else if (line.match(/Found\s+\d+\s+error/i)) {
            logError(`  [tsc] ${line}`);
          } else {
            logDebug(`  [tsc] ${line}`);
          }
        });
      });

      build.stderr.on('data', (data) => {
        const lines = data.toString().split('\n').filter(l => l.trim());
        lines.forEach(line => {
          if (line.match(/error\s+TS\d+/i) || line.includes('error')) {
            logError(`  [tsc] ${line}`);
          } else {
            logDebug(`  [tsc-stderr] ${line}`);
          }
        });
      });
    });
  } else {
    const stat = fs.statSync(distPath);
    const mtime = stat.mtime.toLocaleString('zh-CN');
    logKV('已编译', path.relative(PROJECT_ROOT, distPath), 'DEBUG');
    logKV('大小', `${(stat.size / 1024).toFixed(2)}KB`, 'DEBUG');
    logKV('修改时间', mtime, 'DEBUG');

    // 对比源文件时间，提示是否需要重新编译
    if (fs.existsSync(srcEntry)) {
      const srcStat = fs.statSync(srcEntry);
      if (srcStat.mtime > stat.mtime) {
        const ageMs = srcStat.mtime - stat.mtime;
        const ageMin = Math.round(ageMs / 60000);
        logWarning(`⚠️  [分支: 源/产物时间对比] 源文件比编译产物新`);
        logWarning(`   源文件: ${srcStat.mtime.toISOString()}`);
        logWarning(`   产物:   ${stat.mtime.toISOString()}`);
        logWarning(`   差距:   ${ageMin} 分钟前修改的源未重新编译`);
        logWarning(`   决策: ⚠️  继续使用旧产物 (不阻塞启动)`);
        logWarning(`   建议: cd server && npm run build`);
      } else {
        const leadMs = stat.mtime - srcStat.mtime;
        const leadMin = Math.round(leadMs / 60000);
        logInfo(`   ${COLORS.DIM}│${COLORS.RESET} ${COLORS.GREEN}✓${COLORS.RESET} [分支: 源/产物时间对比] 产物比源新 ${leadMin} 分钟 → ${COLORS.GREEN}无需重新编译${COLORS.RESET}`);
      }
    }

    logSuccess(`✅ [分支: 编译状态] 后端已编译 (${(stat.size / 1024).toFixed(2)}KB, ${mtime})`);
  }
}

async function startBackend() {
  logStep('BACKEND', '启动后端服务...');
  logSeparator();

  const backendStartTime = Date.now();
  const distPath = path.join(PROJECT_ROOT, 'server', 'dist', 'index.js');
  const env = { ...process.env, HOST: '0.0.0.0' };

  logKV('命令', 'node server/dist/index.js', 'INFO');
  logKV('入口', path.relative(PROJECT_ROOT, distPath), 'INFO');
  logKV('端口', '3000 (默认)', 'INFO');
  logKV('绑定', '0.0.0.0 (所有网卡)', 'INFO');
  logKV('CWD (用户)', process.cwd(), 'DEBUG');
  logKV('CWD (后端)', PROJECT_ROOT, 'DEBUG');
  logKV('Node 路径', process.execPath, 'DEBUG');
  logKV('Node 版本', process.version, 'DEBUG');
  logKV('PID (待定)', '即将生成...', 'DEBUG');

  // 关键环境变量（脱敏）
  const sensitiveEnvKeys = Object.keys(env).filter(k => /SECRET|TOKEN|KEY|PASS|WEBHOOK/i.test(k));
  logDebug(`  ${COLORS.DIM}│${COLORS.RESET} ${COLORS.CYAN}敏感环境变量${COLORS.RESET} (${sensitiveEnvKeys.length} 个):`);
  sensitiveEnvKeys.forEach(k => {
    const v = env[k];
    logKV(`    ${k}`, v ? `${v.slice(0, 4)}***(${v.length}字符)` : '(空)', 'DEBUG');
  });

  // 收集后端错误输出（仅 stderr，因为 stdout 已 inherit 到终端）
  let stderrData = '';

  // 子进程必须以 PROJECT_ROOT 为 cwd，否则子进程内部的相对路径（如 './server/data/dev.db'）会失败
  const backend = spawn('node', ['server/dist/index.js'], {
    cwd: PROJECT_ROOT,
    shell: true,
    stdio: ['inherit', 'inherit', 'pipe'],  // stdout=inherit, 后端日志直接输出到终端
    env,
  });

  backendProcess = backend;

  logSuccess(`✅ 后端进程已启动`);
  logKV('PID', String(backend.pid), 'INFO');
  logKV('启动时间', getLocalTime(true), 'INFO');
  logDebug(`  ${COLORS.DIM}│${COLORS.RESET} ${COLORS.CYAN}提示${COLORS.RESET}: tail -f ${STARTUP_LOG} 可跟踪完整日志`);

  // 写入 PID 文件
  try {
    fs.writeFileSync(PID_FILE, String(backend.pid));
    logDebug(`  ${COLORS.DIM}│${COLORS.RESET} PID 文件已写入: ${PID_FILE}`);
  } catch (e) {
    logWarning(`⚠️  [分支: PID 写入] PID 文件写入失败: ${e.message}`);
    logWarning(`   决策: ⚠️  继续启动但 stop-all 将无法找到进程`);
    logWarning(`   影响: stop-all 命令会失败，需手动 kill ${backend.pid}`);
  }

  // 捕获 stderr（包含错误堆栈）
  // 注: stdout 已是 inherit，直接输出到终端，无需额外监听
  if (backend.stderr) {
    logInfo(`   ${COLORS.DIM}│${COLORS.RESET} ${COLORS.CYAN}ⓘ${COLORS.RESET} [分支: stderr 捕获] 已启用 (错误堆栈会写入启动日志)`);
    backend.stderr.on('data', (data) => {
      const text = data.toString();
      stderrData += text;
      process.stderr.write(data);
      writeStartupLog('BACKEND_STDERR', text, { pid: backend.pid });
    });
  } else {
    logWarning(`⚠️  [分支: stderr 捕获] 后端 stderr 不可用`);
    logWarning(`   决策: ⚠️  无法捕获后端错误堆栈`);
  }

  backend.on('error', (err) => {
    lastBackendError = err.message;
    lastBackendStack = err.stack;

    logError(`❌ [分支: 后端 spawn error 事件] 启动失败`);
    logError(`   消息: ${err.message}`);
    logError(`   错误代码: ${err.code || 'N/A'}`);
    logError(`   errno: ${err.errno || 'N/A'}`);
    logError(`   syscall: ${err.syscall || 'N/A'}`);
    logError(`   PID: ${backend.pid || 'N/A'}`);
    logError(`   路径: ${err.path || 'N/A'}`);

    // 特定错误码的决策建议
    if (err.code === 'ENOENT') {
      logError(`   诊断: ENOENT = 文件不存在`);
      logError(`   决策: ❌ 终止 (找不到入口)`);
    } else if (err.code === 'EACCES') {
      logError(`   诊断: EACCES = 权限不足`);
      logError(`   决策: ❌ 终止 (无执行权限)`);
    } else if (err.code === 'EADDRINUSE') {
      logError(`   诊断: EADDRINUSE = 端口已被占用`);
      logError(`   决策: ❌ 终止 (端口冲突)`);
    }

    if (err.stack) {
      logError(`   错误堆栈:`);
      err.stack.split('\n').slice(0, 10).forEach(line => {
        logError(`     ${line}`);
      });
    }
    writeStartupLog('ERROR', '后端启动失败', { error: err.message, code: err.code, stack: err.stack });

    if (!isShuttingDown && backendRestartCount < MAX_BACKEND_RESTARTS) {
      logWarning(`⚠️  [分支: 重启决策] 触发自动重启 (${backendRestartCount + 1}/${MAX_BACKEND_RESTARTS})`);
      logWarning(`   决策: ✅ 计划重启后端`);
    } else {
      if (backendRestartCount >= MAX_BACKEND_RESTARTS) {
        logError(`❌ [分支: 重启决策] 已达最大重启次数 (${MAX_BACKEND_RESTARTS})`);
      } else {
        logError(`❌ [分支: 重启决策] 正在关闭过程中，跳过重启`);
      }
      logError(`   决策: ❌ 终止启动`);
      logError(`   请检查:`);
      logError(`     1. ${path.relative(PROJECT_ROOT, distPath)} 是否存在`);
      logError(`     2. 依赖是否安装: cd server && npm install`);
      logError(`     3. 数据库是否就绪: server/.env 中的 DATABASE_URL`);
      process.exit(1);
    }
  });

  backend.on('close', (code, signal) => {
    const lifetime = ((Date.now() - backendStartTime) / 1000).toFixed(2);
    logDebug(`  ${COLORS.DIM}│${COLORS.RESET} [后端退出事件] code=${code} signal=${signal} 存活 ${lifetime}s`);

    // 决策点 1: 是否在正常关闭
    if (isShuttingDown) {
      logInfo(`   ${COLORS.DIM}│${COLORS.RESET} [分支: 关闭状态] 后端正常关闭 (收到终止信号)`);
      logInfo(`   决策: ✅ 不重启，清理资源`);
      return;
    }
    logInfo(`   ${COLORS.DIM}│${COLORS.RESET} [分支: 关闭状态] 非预期关闭 (isShuttingDown=false)`);

    // 决策点 2: 退出码分析
    if (code !== 0) {
      logError(`❌ [分支: 后端异常退出] 后端进程异常退出 (存活 ${lifetime}s)`);
      logError(`   退出码: ${code}`);
      logError(`   信号: ${signal || '无'}`);
      logError(`   PID: ${backend.pid}`);

      // 特定退出码诊断
      if (code === 1) {
        logError(`   诊断: code=1 = 通用错误 (可能是 unhandled exception)`);
      } else if (code === 137) {
        logError(`   诊断: code=137 = SIGKILL (9+128) - 通常是 OOM Killer`);
      } else if (code === 143) {
        logError(`   诊断: code=143 = SIGTERM (15+128) - 通常是外部 terminate`);
      } else if (signal === 'SIGSEGV') {
        logError(`   诊断: SIGSEGV = 段错误 (内存访问违规)`);
      }

      // 🚨 发送崩溃告警
      sendAlert('BACKEND_CRASH', '后端进程意外退出', {
        exitCode: code || '无',
        signal: signal || '无',
        pid: String(backend.pid),
        lifetime: `${lifetime}s`,
        error: lastBackendError || '未知',
        restartCount: `${backendRestartCount}/${MAX_BACKEND_RESTARTS}`,
      });

      // 显示后端 stderr 中的错误信息
      if (stderrData.trim()) {
        logError(`   后端错误输出 (最近 30 行):`);
        const errorLines = stderrData.trim().split('\n').slice(-30);
        logError(`   ${'─'.repeat(60)}`);
        errorLines.forEach(line => {
          logError(`     ${line}`);
        });
        logError(`   ${'─'.repeat(60)}`);
        lastBackendStack = stderrData;
      } else {
        logError(`   ${COLORS.DIM}(无 stderr 输出，可能被 OOM Killer 或外部信号终止)${COLORS.RESET}`);
        logError(`   ${COLORS.DIM}可运行 dmesg | grep -i 'killed process' 查看内核日志${COLORS.RESET}`);
      }

      // 决策点 3: 是否自动重启
      if (backendRestartCount < MAX_BACKEND_RESTARTS) {
        backendRestartCount++;
        logWarning('');
        logInfo(`   ${COLORS.DIM}│${COLORS.RESET} ${COLORS.YELLOW}ⓘ${COLORS.RESET} [分支: 重启决策] 剩余 ${MAX_BACKEND_RESTARTS - backendRestartCount + 1} 次重试机会`);
        logWarning(`🔄 自动重启后端 (${backendRestartCount}/${MAX_BACKEND_RESTARTS})...`);
        logWarning(`   重试延迟: 2 秒`);
        logWarning(`   决策: ✅ 调度重启任务`);

        // 清空错误缓存
        stderrData = '';

        setTimeout(async () => {
          logInfo(`   ${COLORS.DIM}│${COLORS.RESET} [分支: 重启执行] 开始第 ${backendRestartCount} 次重启`);
          try {
            await startBackend();
            logSuccess(`✅ [分支: 重启结果] 后端重启成功 (第 ${backendRestartCount} 次)`);
          } catch (restartErr) {
            logError(`❌ [分支: 重启结果] 后端重启失败: ${restartErr.message}`);
            if (restartErr.stack) {
              logError(`   堆栈: ${restartErr.stack}`);
            }
          }
        }, 2000);
      } else {
        logError(``);
        logError(`❌ [分支: 重启决策] 后端已重启 ${MAX_BACKEND_RESTARTS} 次仍失败，停止重试`);

        // 🚨 发送最严重告警：重启耗尽
        sendAlert('RESTART_EXHAUSTED', '后端重启次数耗尽，服务可能不可用', {
          maxRestarts: String(MAX_BACKEND_RESTARTS),
          lastError: lastBackendError || '未知',
          suggestion: '请人工检查后端日志并手动重启',
        });

        logError(``);
        logError(`   ========== 最后一次错误详情 ==========`);
        if (lastBackendError) {
          logError(`   错误: ${lastBackendError}`);
        }
        if (lastBackendStack) {
          logError(`   堆栈:`);
          lastBackendStack.split('\n').slice(0, 15).forEach(line => {
            logError(`     ${line}`);
          });
        }
        logError(`   ======================================`);
        logError(``);
        logError(`   排查建议:`);
        logError(`   1. 检查 server/dist/index.js 是否存在`);
        logError(`   2. 运行 'cd server && npm run build' 重新编译`);
        logError(`   3. 检查数据库文件 server/data/dev.db`);
        logError(`   4. 检查 server/.env 配置是否正确`);
        logError(`   5. 手动运行 'node server/dist/index.js' 查看完整错误`);
        logError(`   6. 查看启动日志: cat ${STARTUP_LOG}`);
        logError(`   7. 查看告警日志: cat ${ALERT_LOG}`);
        process.exit(1);
      }
    } else {
      logInfo(`  ${COLORS.DIM}│${COLORS.RESET} 后端正常退出 (code=0, 存活 ${lifetime}s)`);
    }
  });

  return { backend, startTime: backendStartTime };
}

async function waitForBackend(maxRetries = 10) {
  logStep('HEALTH', '等待后端就绪...');

  logInfo(`   ${COLORS.DIM}│${COLORS.RESET} ${COLORS.CYAN}ⓘ${COLORS.RESET} [分支: 健康检查配置] URL=http://localhost:3000/api/health, 最大重试=${maxRetries}, 初始延迟=2s, 单次超时=2s, 重试间隔=800ms`);

  await delay(2000);

  let backendReady = false;
  let lastError = null;
  let lastStatusCode = null;
  let lastResponse = null;
  const failedAttempts = [];

  for (let i = 0; i < maxRetries; i++) {
    const attemptStart = Date.now();

    try {
      const http = require('http');

      await new Promise((resolve, reject) => {
        const req = http.get('http://localhost:3000/api/health', (res) => {
          let data = '';
          res.on('data', chunk => data += chunk);
          res.on('end', () => {
            const attemptTime = Date.now() - attemptStart;

            if (res.statusCode === 200) {
              try {
                const json = JSON.parse(data);
                logInfo(`   ${COLORS.DIM}│${COLORS.RESET} ${COLORS.GREEN}✓${COLORS.RESET} [分支: 健康检查第 ${i + 1}/${maxRetries} 次] 成功 (${attemptTime}ms)`);
                logDebug(`  响应: ${JSON.stringify(json)}`);
                logInfo(`   决策: ✅ 标记后端就绪，跳出循环`);
                backendReady = true;
              } catch (parseErr) {
                const record = { attempt: i + 1, error: '响应解析失败', data: data.slice(0, 100), time: attemptTime };
                failedAttempts.push(record);
                logWarning(`⚠️  [分支: 响应解析] 尝试 ${i + 1}/${maxRetries}: JSON 解析失败 (${attemptTime}ms)`);
                logWarning(`   数据: ${data.slice(0, 200)}`);
                logWarning(`   错误: ${parseErr.message}`);
                logWarning(`   决策: ⚠️  视为非健康，继续重试`);
                lastResponse = data;
              }
            } else {
              lastStatusCode = res.statusCode;
              const record = { attempt: i + 1, error: `状态码 ${res.statusCode}`, data: data.slice(0, 100), time: attemptTime };
              failedAttempts.push(record);
              logDebug(`  尝试 ${i + 1}/${maxRetries}: 状态码 ${res.statusCode} (${attemptTime}ms)`);
              lastResponse = data;
            }
            resolve();
          });
        });

        req.on('error', (err) => {
          lastError = err;
          const attemptTime = Date.now() - attemptStart;
          const record = { attempt: i + 1, error: err.code || err.message, errno: err.errno, time: attemptTime };
          failedAttempts.push(record);
          logDebug(`  尝试 ${i + 1}/${maxRetries}: 连接失败 - ${err.message} (${attemptTime}ms)`);
          resolve();
        });

        req.setTimeout(2000, () => {
          const attemptTime = Date.now() - attemptStart;
          const record = { attempt: i + 1, error: '请求超时', time: attemptTime };
          failedAttempts.push(record);
          logDebug(`  尝试 ${i + 1}/${maxRetries}: 请求超时 (${attemptTime}ms)`);
          req.destroy();
          resolve();
        });
      });

      if (backendReady) break;

    } catch (err) {
      lastError = err;
      const attemptTime = Date.now() - attemptStart;
      const record = { attempt: i + 1, error: err.message, time: attemptTime };
      failedAttempts.push(record);
      logDebug(`  尝试 ${i + 1}/${maxRetries}: 异常 - ${err.message}`);
    }

    await delay(800);
  }

  // 决策点: 健康检查最终结果
  if (backendReady) {
    logSuccess(`✅ [分支: 健康检查结果] 后端已就绪 (尝试 ${maxRetries - failedAttempts.length}/${maxRetries} 次后成功)`);
    return true;
  } else {
    logWarning(`⚠️  [分支: 健康检查结果] 健康检查失败，已用尽 ${maxRetries} 次重试`);
    logWarning('');
    logWarning('  失败详情:');

    if (failedAttempts.length > 0) {
      const lastFew = failedAttempts.slice(-5);
      lastFew.forEach((f, idx) => {
        logWarning(`    #${f.attempt}: ${f.error} (${f.time}ms)`);
        if (f.data) {
          logDebug(`         响应: ${f.data}`);
        }
        if (f.errno) {
          logDebug(`         错误码: ${f.errno}`);
        }
      });
    }

    logWarning('');
    logWarning('  诊断建议:');

    if (lastError) {
      if (lastError.code === 'ECONNREFUSED') {
        logWarning('    • [分支: ECONNREFUSED] 连接被拒绝 - 后端可能未启动或端口错误');
        logWarning('    • 决策: ❌ 后端不可达，但不阻塞前端启动');
        logWarning('    • 检查后端进程是否在运行: ps aux | grep node');
        logWarning('    • 检查端口是否被监听: lsof -i :3000');
        logWarning('    • 查看启动日志: cat ' + STARTUP_LOG);
      } else if (lastError.code === 'ETIMEDOUT' || lastError.code === 'ESOCKETTIMEDOUT') {
        logWarning('    • [分支: ETIMEDOUT] 连接超时 - 后端响应过慢或卡死');
        logWarning('    • 决策: ❌ 后端无响应');
        logWarning('    • 检查后端日志是否有错误');
        logWarning('    • 尝试重启后端服务');
      } else if (lastError.code === 'ECONNRESET') {
        logWarning('    • [分支: ECONNRESET] 连接被重置 - 后端可能崩溃');
        logWarning('    • 决策: ❌ 后端不稳定');
        logWarning('    • 检查后端日志是否有异常');
      } else {
        logWarning(`    • [分支: 未知错误] 类型: ${lastError.code || '未知'}`);
        logWarning(`    • 决策: ❌ 未知错误，继续启动前端`);
        logWarning(`    • 信息: ${lastError.message}`);
      }
    }

    if (lastStatusCode) {
      if (lastStatusCode === 404) {
        logWarning('    • [分支: 404] Not Found - 健康检查路由不存在');
        logWarning('    • 决策: ❌ 后端可能不是预期版本');
        logWarning('    • 确认后端代码中是否定义了 /api/health');
      } else if (lastStatusCode >= 500) {
        logWarning(`    • [分支: 5xx] ${lastStatusCode} 服务器错误 - 后端内部错误`);
        logWarning('    • 决策: ❌ 后端逻辑异常');
        logWarning('    • 检查后端日志获取详细错误信息');
      } else if (lastStatusCode >= 400) {
        logWarning(`    • [分支: 4xx] ${lastStatusCode} 客户端错误 - 请求格式问题`);
      }
    }

    if (lastResponse) {
      logWarning(`    • 最后响应: ${lastResponse.slice(0, 200)}`);
    }

    logWarning('');
    logWarning('  [分支: 整体决策] 继续启动前端，但部分功能可能不可用');
    return false;
  }
}

function startHealthMonitor() {
  ensurePidDir();
  
  const logHealth = (msg) => {
    const ts = getLocalTime();
    const entry = `${ts} ${msg}\n`;
    fs.appendFileSync(HEALTH_LOG, entry);
  };
  
  logHealth('HEALTH_MONITOR_STARTED');
  
  setInterval(async () => {
    if (isShuttingDown) return;
    
    try {
      const http = require('http');
      const attemptStart = Date.now();
      await new Promise((resolve, reject) => {
        const req = http.get('http://localhost:3000/api/health', (res) => {
          let data = '';
          res.on('data', chunk => data += chunk);
          res.on('end', () => {
            const attemptTime = Date.now() - attemptStart;
            if (res.statusCode === 200) {
              logHealth(`OK status=${res.statusCode}`);
              writeStructuredLog('OK', 'HEALTH', '健康检查通过', {
                statusCode: res.statusCode,
                responseTime: `${attemptTime}ms`,
                url: 'http://localhost:3000/api/health',
              });
            } else {
              logHealth(`WARN status=${res.statusCode} body=${data.slice(0,100)}`);
              writeStructuredLog('WARN', 'HEALTH', `健康检查异常: HTTP ${res.statusCode}`, {
                statusCode: res.statusCode,
                body: data.slice(0, 200),
                url: 'http://localhost:3000/api/health',
              });
            }
            resolve(undefined);
          });
        });
        req.on('error', (err) => {
          logHealth(`ERROR ${err.code}: ${err.message}`);
          writeStructuredLog('ERROR', 'HEALTH', '健康检查失败', {
            errorCode: err.code || 'UNKNOWN',
            errorMessage: err.message,
            url: 'http://localhost:3000/api/health',
          });
          reject(err);
        });
        req.setTimeout(5000, () => { req.destroy(); resolve(undefined); });
      });
    } catch (err) {
      logHealth(`DOWN error=${err.message}`);
      
      // 🚨 发送健康检查失败告警
      sendAlert('HEALTH_DOWN', '后端健康检查失败，服务可能不可达', {
        error: err.code || err.message,
        url: 'http://localhost:3000/api/health',
        checkInterval: '15s',
        suggestion: '监控将尝试自动恢复',
      });
      
      // Auto-restart on health check failure (separate from crash restart)
      if (!isShuttingDown && backendProcess && backendRestartCount < MAX_BACKEND_RESTARTS) {
        logWarning(`[MONITOR] 后端健康检查失败，尝试自动恢复...`);
        // Kill stale process first
        try { backendProcess.kill('SIGTERM'); } catch {}
        
        setTimeout(async () => {
          if (!isShuttingDown) {
            try {
              await startBackend();
              logSuccess('[MONITOR] 后端自动恢复成功');
              logHealth('RECOVERED');
              // 🚨 发送恢复成功通知（低频，让管理员知道已恢复）
              sendAlert('RECOVERY_SUCCESS', '后端服务已自动恢复正常', {
                recoverMethod: 'health-monitor-auto-restart',
                duration: '<30s',
              });
            } catch (e) {
              logError(`[MONITOR] 自动恢复失败: ${e.message}`);
              logHealth(`RECOVERY_FAILED ${e.message}`);
              // 🚨 发送恢复失败告警
              sendAlert('RECOVERY_FAILED', '后端自动恢复失败', {
                recoveryError: e.message,
                restartCount: `${backendRestartCount}/${MAX_BACKEND_RESTARTS}`,
              });
            }
          }
        }, 2000);
      }
    }
  }, 15000); // Check every 15 seconds
}

async function startFrontend() {
  logStep('FRONTEND', '启动前端服务...');
  logSeparator();

  const frontendStartTime = Date.now();
  const viteConfigPath = path.join(PROJECT_ROOT, 'vite.config.ts');
  const packageJsonPath = path.join(PROJECT_ROOT, 'package.json');

  logKV('命令', 'npx vite --host 0.0.0.0', 'INFO');
  logKV('端口', '5173 (Vite 默认)', 'INFO');
  logKV('绑定', '0.0.0.0 (所有网卡)', 'INFO');
  logKV('CWD (用户)', process.cwd(), 'DEBUG');
  logKV('CWD (前端)', PROJECT_ROOT, 'DEBUG');

  // 检查 Vite 配置
  if (fs.existsSync(viteConfigPath)) {
    const stat = fs.statSync(viteConfigPath);
    logKV('vite.config.ts', `${(stat.size / 1024).toFixed(2)}KB, 修改于 ${stat.mtime.toLocaleString('zh-CN')}`, 'DEBUG');
    logInfo(`   ${COLORS.DIM}│${COLORS.RESET} ${COLORS.GREEN}✓${COLORS.RESET} [分支: Vite 配置] 已找到`);
  } else {
    logInfo(`   ${COLORS.DIM}│${COLORS.RESET} ${COLORS.YELLOW}ⓘ${COLORS.RESET} [分支: Vite 配置] 不存在，将使用默认配置`);
  }

  // 检查 package.json
  if (fs.existsSync(packageJsonPath)) {
    try {
      const pkg = JSON.parse(fs.readFileSync(packageJsonPath, 'utf-8'));
      logKV('项目名', pkg.name || 'unknown', 'DEBUG');
      logKV('版本', pkg.version || 'unknown', 'DEBUG');
      const viteVer = pkg.devDependencies?.vite || pkg.dependencies?.vite;
      logKV('Vite 依赖', viteVer || '未声明', 'DEBUG');
      if (!viteVer) {
        logWarning(`⚠️  [分支: Vite 依赖] package.json 未声明 vite`);
        logWarning(`   决策: ⚠️  启动可能失败 (找不到 vite 命令)`);
      } else {
        logInfo(`   ${COLORS.DIM}│${COLORS.RESET} ${COLORS.GREEN}✓${COLORS.RESET} [分支: Vite 依赖] 已声明 v${viteVer.replace(/[\^~]/, '')}`);
      }
    } catch (e) {
      logWarning(`⚠️  [分支: package.json 解析] 失败: ${e.message}`);
      logWarning(`   决策: ⚠️  使用空配置继续`);
    }
  } else {
    logError(`❌ [分支: package.json 存在性] 不存在: ${packageJsonPath}`);
    logError(`   决策: ❌ 前端无法启动`);
  }

  // 检查 node_modules
  const nodeModules = path.join(PROJECT_ROOT, 'node_modules');
  if (fs.existsSync(nodeModules)) {
    const stat = fs.statSync(nodeModules);
    const pkgCount = fs.readdirSync(nodeModules).filter(d => !d.startsWith('.')).length;
    logKV('node_modules', `存在 (${pkgCount} 个顶层包, 修改于 ${stat.mtime.toLocaleString('zh-CN')})`, 'DEBUG');
    logInfo(`   ${COLORS.DIM}│${COLORS.RESET} ${COLORS.GREEN}✓${COLORS.RESET} [分支: 前端依赖目录] 存在，含 ${pkgCount} 个包`);

    // 检查关键依赖
    const criticalDeps = ['vite', 'react', 'react-dom'];
    const missingDeps = criticalDeps.filter(d => !fs.existsSync(path.join(nodeModules, d)));
    if (missingDeps.length > 0) {
      logWarning(`⚠️  [分支: 关键依赖完整性] 缺失: ${missingDeps.join(', ')}`);
      logWarning(`   决策: ⚠️  启动可能失败`);
      logWarning(`   解决方案: npm install ${missingDeps.join(' ')}`);
    } else {
      logInfo(`   ${COLORS.DIM}│${COLORS.RESET} ${COLORS.GREEN}✓${COLORS.RESET} [分支: 关键依赖] vite/react/react-dom 全部就位`);
    }
  } else {
    logError(`❌ [分支: 前端依赖目录] node_modules 不存在`);
    logError(`   路径: ${nodeModules}`);
    logError(`   决策: ❌ 终止启动`);
    logError(`   解决方案: cd ${path.relative(process.cwd(), PROJECT_ROOT) || '.'} && npm install`);
    throw new Error('Missing node_modules');
  }

  logDebug(`  ${COLORS.DIM}│${COLORS.RESET} ${COLORS.CYAN}提示${COLORS.RESET}: Vite 启动可能需要 5-15 秒`);

  // 子进程必须以 PROJECT_ROOT 为 cwd，否则 Vite 找不到配置和依赖
  logInfo(`   ${COLORS.DIM}│${COLORS.RESET} ${COLORS.CYAN}ⓘ${COLORS.RESET} [分支: 启动方式] spawn 模式 (cwd=${PROJECT_ROOT}, shell=true)`);
  const frontend = spawn('npx', ['vite', '--host', '0.0.0.0'], {
    cwd: PROJECT_ROOT,
    shell: true,
    stdio: 'inherit',
  });

  logSuccess(`✅ [分支: 前端启动] 前端进程已启动`);
  logKV('PID', String(frontend.pid), 'INFO');
  logKV('启动时间', getLocalTime(true), 'INFO');

  frontend.on('error', (err) => {
    logError(`❌ [分支: 前端 spawn error 事件] 启动失败`);
    logError(`   消息: ${err.message}`);
    logError(`   错误代码: ${err.code || 'N/A'}`);
    logError(`   errno: ${err.errno || 'N/A'}`);
    logError(`   PID: ${frontend.pid || 'N/A'}`);
    logError(`   路径: ${err.path || 'N/A'}`);

    // 错误码诊断
    if (err.code === 'ENOENT') {
      logError(`   诊断: ENOENT = npx 或 vite 不存在`);
      logError(`   决策: ❌ 终止 (找不到 npx/vite 可执行文件)`);
    } else if (err.code === 'EACCES') {
      logError(`   诊断: EACCES = 权限不足`);
      logError(`   决策: ❌ 终止 (无执行权限)`);
    } else if (err.code === 'EADDRINUSE') {
      logError(`   诊断: EADDRINUSE = 端口 5173 已被占用`);
      logError(`   决策: ❌ 终止 (端口冲突)`);
    }

    if (err.stack) {
      logError(`   错误堆栈:`);
      err.stack.split('\n').slice(0, 10).forEach(line => {
        logError(`     ${line}`);
      });
    }
    logError(`   排查建议:`);
    logError(`     1. 运行 npm install 安装前端依赖`);
    logError(`     2. 检查 vite.config.ts 配置`);
    logError(`     3. 手动运行: npx vite --host 0.0.0.0`);
    logError(`     4. 如端口冲突: lsof -i :5173 查看占用进程`);
    writeStartupLog('ERROR', '前端启动失败', { error: err.message, code: err.code, stack: err.stack });
    process.exit(1);
  });

  frontend.on('close', (code, signal) => {
    const lifetime = ((Date.now() - frontendStartTime) / 1000).toFixed(2);
    logDebug(`  ${COLORS.DIM}│${COLORS.RESET} [前端退出事件] code=${code} signal=${signal} 存活 ${lifetime}s`);

    if (code !== 0) {
      logError(`❌ [分支: 前端异常退出] (存活 ${lifetime}s)`);
      logError(`   退出码: ${code}`);
      logError(`   信号: ${signal || '无'}`);

      // 退出码诊断
      if (code === 137) {
        logError(`   诊断: code=137 = OOM Killed 或手动 SIGKILL`);
      } else if (code === 143) {
        logError(`   诊断: code=143 = SIGTERM`);
      }

      writeStartupLog('ERROR', '前端进程异常退出', { code, signal, lifetime });
    } else {
      logInfo(`   ${COLORS.DIM}│${COLORS.RESET} [分支: 前端正常退出] code=0, 存活 ${lifetime}s`);
    }
  });

  return { frontend, startTime: frontendStartTime };
}

async function main() {
  try {
    log('\n╔════════════════════════════════════════════════════════╗', COLORS.PURPLE);
    log('║        🚀 GrowthDashboard 一键启动 v3.0               ║', COLORS.PURPLE);
    log('╚════════════════════════════════════════════════════════╝\n', COLORS.PURPLE);

    // 启动信息摘要
    log(`${COLORS.DIM}启动时间: ${getLocalTime(true)}${COLORS.RESET}`);
    log(`${COLORS.DIM}会话ID:   ${SESSION_ID}${COLORS.RESET}`);
    log(`${COLORS.DIM}启动日志: ${STARTUP_LOG}${COLORS.RESET}`);
    log(`${COLORS.DIM}日志级别: 详细 (使用 NO_LOG_FILE=1 可禁用文件日志)${COLORS.RESET}\n`);

    ensurePidDir();

    const totalStartTime = Date.now();
    const stepTimings = {};

    // ===== 步骤 1: 环境检查 =====
    log(`${COLORS.CYAN}┌─ 步骤 1/7: 环境检查 ─────────────────────────────────${COLORS.RESET}`);
    const t1 = Date.now();
    const envOk = checkEnvironment();
    stepTimings.env = Date.now() - t1;
    log(`${COLORS.DIM}└─ 耗时: ${stepTimings.env}ms${COLORS.RESET}\n`);

    if (!envOk) {
      logError(`❌ [分支: 步骤 1 决策] 环境检查未通过 → 终止启动`);
      logError(`   决策依据: envOk=${envOk}`);
      logError(`   详细日志: cat ${STARTUP_LOG}`);
      process.exit(1);
    }
    logInfo(`   ${COLORS.DIM}│${COLORS.RESET} [分支: 步骤 1 决策] 环境检查通过 → 继续步骤 2`);

    // ===== 步骤 2: 端口检查 =====
    log(`${COLORS.CYAN}┌─ 步骤 2/7: 端口检查 ─────────────────────────────────${COLORS.RESET}`);
    const t2 = Date.now();
    const portsOk = await checkPorts();
    stepTimings.ports = Date.now() - t2;
    log(`${COLORS.DIM}└─ 耗时: ${stepTimings.ports}ms${COLORS.RESET}\n`);

    if (!portsOk) {
      logError(`❌ [分支: 步骤 2 决策] 端口检查失败 → 终止启动`);
      logError(`   决策依据: portsOk=${portsOk}`);
      logError(`   详细日志: cat ${STARTUP_LOG}`);
      process.exit(1);
    }
    logInfo(`   ${COLORS.DIM}│${COLORS.RESET} [分支: 步骤 2 决策] 端口检查通过 → 继续步骤 3`);

    // ===== 步骤 3: 文件检查 =====
    log(`${COLORS.CYAN}┌─ 步骤 3/7: 文件检查 ─────────────────────────────────${COLORS.RESET}`);
    const t3 = Date.now();
    const filesOk = checkFiles();
    stepTimings.files = Date.now() - t3;
    log(`${COLORS.DIM}└─ 耗时: ${stepTimings.files}ms${COLORS.RESET}\n`);

    if (!filesOk) {
      logError(`❌ [分支: 步骤 3 决策] 文件检查失败 → 终止启动`);
      logError(`   决策依据: filesOk=${filesOk}`);
      logError(`   详细日志: cat ${STARTUP_LOG}`);
      process.exit(1);
    }
    logInfo(`   ${COLORS.DIM}│${COLORS.RESET} [分支: 步骤 3 决策] 文件检查通过 → 继续步骤 4`);

    // ===== 步骤 4: 数据库检查 =====
    log(`${COLORS.CYAN}┌─ 步骤 4/7: 数据库检查 ───────────────────────────────${COLORS.RESET}`);
    const t4 = Date.now();
    checkDatabase();
    stepTimings.db = Date.now() - t4;
    log(`${COLORS.DIM}└─ 耗时: ${stepTimings.db}ms${COLORS.RESET}\n`);
    logInfo(`   ${COLORS.DIM}│${COLORS.RESET} [分支: 步骤 4 决策] 数据库检查完成 (无论是否存在) → 继续步骤 5`);

    // ===== 步骤 5: 后端编译 =====
    log(`${COLORS.CYAN}┌─ 步骤 5/7: 后端编译 ─────────────────────────────────${COLORS.RESET}`);
    const t5 = Date.now();
    try {
      await checkAndBuildBackend();
    } catch (buildErr) {
      logError(`❌ [分支: 步骤 5 决策] 后端编译失败 → 终止启动`);
      logError(`   错误: ${buildErr.message}`);
      logError(`   决策依据: buildErr thrown`);
      logError(`   详细日志: cat ${STARTUP_LOG}`);
      process.exit(1);
    }
    stepTimings.build = Date.now() - t5;
    log(`${COLORS.DIM}└─ 耗时: ${stepTimings.build}ms${COLORS.RESET}\n`);
    logInfo(`   ${COLORS.DIM}│${COLORS.RESET} [分支: 步骤 5 决策] 后端编译完成 → 继续步骤 6`);

    // ===== 步骤 6: 启动后端 =====
    log(`${COLORS.CYAN}┌─ 步骤 6/7: 启动后端 ─────────────────────────────────${COLORS.RESET}`);
    const t6 = Date.now();
    let backend, backendStartTime;
    try {
      ({ backend, startTime: backendStartTime } = await startBackend());
    } catch (backendErr) {
      logError(`❌ [分支: 步骤 6 决策] 后端启动失败 → 终止启动`);
      logError(`   错误: ${backendErr.message}`);
      if (backendErr.stack) {
        logError(`   堆栈: ${backendErr.stack}`);
      }
      process.exit(1);
    }
    stepTimings.backendStart = Date.now() - t6;
    log(`${COLORS.DIM}└─ 启动耗时: ${stepTimings.backendStart}ms${COLORS.RESET}\n`);
    logInfo(`   ${COLORS.DIM}│${COLORS.RESET} [分支: 步骤 6 决策] 后端进程已 spawn (PID=${backend.pid}) → 继续步骤 7`);

    // ===== 步骤 7: 健康检查 =====
    log(`${COLORS.CYAN}┌─ 步骤 7/7: 健康检查与前端启动 ───────────────────────${COLORS.RESET}`);
    const backendReady = await waitForBackend(10);
    log('');

    // 决策: 是否启动前端 (即使后端不健康也启动)
    if (backendReady) {
      logInfo(`   ${COLORS.DIM}│${COLORS.RESET} [分支: 步骤 7 决策] 后端健康 → 启动前端`);
    } else {
      logWarning(`⚠️  [分支: 步骤 7 决策] 后端不健康但仍启动前端 (用户可能需要调试 UI)`);
    }

    // ===== 启动前端 =====
    let frontend, frontendStartTime;
    try {
      ({ frontend, startTime: frontendStartTime } = await startFrontend());
    } catch (frontendErr) {
      logError(`❌ [分支: 前端启动决策] 前端启动失败 → 终止启动`);
      logError(`   错误: ${frontendErr.message}`);
      process.exit(1);
    }

    // 启动后台健康监控（防止终端关闭后服务异常）
    startHealthMonitor();
    logInfo('📡 健康监控已启动 (每15秒检查一次)');

    await delay(3000);

    const totalMs = Date.now() - totalStartTime;
    const backendMs = Date.now() - backendStartTime - 3000;
    const frontendMs = Date.now() - frontendStartTime;

    // 启动摘要
    log('\n╔════════════════════════════════════════════════════════╗', COLORS.GREEN);
    logSuccess('🎉 GrowthDashboard 全部启动成功！');
    log('╠════════════════════════════════════════════════════════╣', COLORS.GREEN);
    logInfo('🌐 前端地址 (本机):   http://localhost:5173');
    logInfo(`🌐 前端地址 (内网):   http://${LOCAL_IP}:5173`);
    logInfo('🔧 后端地址 (本机):   http://localhost:3000');
    logInfo(`🔧 后端地址 (内网):   http://${LOCAL_IP}:3000`);
    logInfo('🛠️  CMS管理:   http://localhost:5173/cms');
    logInfo('💚 健康检查:   http://localhost:3000/api/health');
    logInfo('📡 健康日志:   ' + HEALTH_LOG);
    logInfo('📋 启动日志:   ' + STARTUP_LOG);
    logInfo('🔑 进程PID文件: ' + PID_FILE);
    log('╠════════════════════════════════════════════════════════╣', COLORS.GREEN);
    log(`⏱️  总耗时: ${totalMs}ms (后端 ${backendMs}ms + 前端 ${frontendMs}ms)`, COLORS.CYAN);
    log(`📊 步骤耗时: env=${stepTimings.env}ms ports=${stepTimings.ports}ms files=${stepTimings.files}ms db=${stepTimings.db}ms build=${stepTimings.build}ms`, COLORS.DIM);
    log(`🏥 后端健康: ${backendReady ? COLORS.GREEN + '✓ 就绪' : COLORS.YELLOW + '⚠ 未就绪 (但继续运行)'}${COLORS.RESET}`, COLORS.DIM);
    log('║                                                        ║', COLORS.GREEN);
    log('║  📋 下方实时输出 API 请求日志 (Ctrl+C 停止全部服务)     ║', COLORS.YELLOW);
    log('║  🔍 排查问题: tail -f ' + STARTUP_LOG + '          ║', COLORS.YELLOW);
    log('╚════════════════════════════════════════════════════════╝\n', COLORS.GREEN);

    writeStartupLog('OK', '启动完成', {
      totalMs,
      backendMs,
      frontendMs,
      stepTimings,
      backendReady,
      backendPid: backend.pid,
      frontendPid: frontend.pid,
    });

    const cleanup = (signalName) => {
      isShuttingDown = true;
      const uptime = ((Date.now() - totalStartTime) / 1000).toFixed(1);
      log('\n');
      logStep('EXIT', `收到 ${signalName} 信号，正在关闭服务 (已运行 ${uptime}s)...`);
      writeStartupLog('INFO', `收到 ${signalName} 信号，正在关闭`, { uptime });
      try {
        if (backendProcess) {
          logInfo(`  ${COLORS.DIM}│${COLORS.RESET} 终止后端 PID ${backendProcess.pid} (SIGTERM)`);
          backendProcess.kill('SIGTERM');
        }
        logInfo(`  ${COLORS.DIM}│${COLORS.RESET} 终止前端 PID ${frontend.pid} (SIGTERM)`);
        frontend.kill('SIGTERM');

        // 5秒后强制 kill
        setTimeout(() => {
          try {
            if (backendProcess && !backendProcess.killed) backendProcess.kill('SIGKILL');
            if (frontend && !frontend.killed) frontend.kill('SIGKILL');
          } catch {}
        }, 5000);

        logSuccess('✅ 服务已停止');
      } catch (err) {
        logError(`停止服务时出错: ${err.message}`);
      }
      try {
        if (fs.existsSync(PID_FILE)) {
          fs.unlinkSync(PID_FILE);
          logDebug(`  ${COLORS.DIM}│${COLORS.RESET} 已清理 PID 文件`);
        }
        if (fs.existsSync(HEALTH_LOG)) {
          fs.appendFileSync(HEALTH_LOG, `${getLocalTime(true)} MONITOR_STOPPED (uptime=${uptime}s)\n`);
        }
        writeStartupLog('INFO', '服务已停止', { uptime });
      } catch {}
      process.exit(0);
    };

    process.on('SIGINT', () => cleanup('SIGINT (Ctrl+C)'));
    process.on('SIGTERM', () => cleanup('SIGTERM'));

  } catch (error) {
    logError(`\n❌ [分支: 主流程 catch] 未捕获的异常导致启动失败`);
    logError(`   错误类型: ${error.constructor?.name || 'Unknown'}`);
    logError(`   错误消息: ${error.message}`);
    if (error.code) logError(`   错误代码: ${error.code}`);
    if (error.errno) logError(`   errno: ${error.errno}`);
    if (error.path) logError(`   路径: ${error.path}`);
    if (error.syscall) logError(`   syscall: ${error.syscall}`);
    logError(`   错误堆栈 (前 20 行):`);
    error.stack?.split('\n').slice(0, 20).forEach(line => {
      logError(`     ${line}`);
    });
    logError(``);
    logError(`   决策: ❌ 终止启动 (exit code 1)`);
    logError(`   完整日志: cat ${STARTUP_LOG}`);
    logError(`   排查建议:`);
    logError(`   1. 重新运行 ./start-all.cjs`);
    logError(`   2. 检查上面的错误堆栈定位问题`);
    logError(`   3. 确认所有依赖已安装: cd server && npm install && cd .. && npm install`);
    logError(`   4. 检查 server/.env 配置`);
    logError(`   5. 用 DEBUG 级别查看详细日志: NO_LOG_FILE=0 ./start-all.cjs`);
    writeStartupLog('FATAL', '启动失败', { error: error.message, code: error.code, stack: error.stack });
    process.exit(1);
  }
}

main();
