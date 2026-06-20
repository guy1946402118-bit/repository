#!/usr/bin/env node
/**
 * stop-all.cjs — GrowthDashboard 一键关闭脚本 v1.0
 *
 * 功能：
 *  - 优雅停止前后端服务（SIGTERM → SIGKILL 升级）
 *  - 写关闭日志（带时间戳、耗时、退出码、错误信息）
 *  - 备份关键日志（health.log、alerts.log、stop.log）
 *  - 清理 PID 文件、临时锁文件
 *  - 显示关闭摘要（运行时长、关闭原因、影响进程）
 *  - 异常恢复：若 PID 文件丢失，按端口 + 进程名匹配
 *
 * 用法：
 *   node stop-all.cjs                 # 正常关闭
 *   node stop-all.cjs --force         # 跳过优雅等待直接 SIGKILL
 *   node stop-all.cjs --no-backup     # 不备份日志
 *   node stop-all.cjs --keep-logs     # 保留日志
 *   STOP_TIMEOUT_MS=5000 node stop-all.cjs
 */

'use strict';

const { execSync } = require('child_process');
const fs = require('fs');
const path = require('path');
const os = require('os');

// ===== 颜色 =====
const COLORS = {
  RED: '\x1b[31m',
  GREEN: '\x1b[32m',
  YELLOW: '\x1b[33m',
  BLUE: '\x1b[34m',
  CYAN: '\x1b[36m',
  DIM: '\x1b[2m',
  BOLD: '\x1b[1m',
  RESET: '\x1b[0m',
};

const log = (msg, color = COLORS.RESET) => console.log(color + msg + COLORS.RESET);
const logInfo = (msg) => log(msg, COLORS.CYAN);
const logSuccess = (msg) => log(msg, COLORS.GREEN);
const logWarn = (msg) => log(msg, COLORS.YELLOW);
const logError = (msg) => log(msg, COLORS.RED);
const logStep = (step, msg) => {
  const ts = getLocalTime();
  console.log(`${COLORS.DIM}${ts}${COLORS.RESET} ${COLORS.BLUE}[${step}]${COLORS.RESET} ${msg}`);
};
const logDebug = (msg) => VERBOSE ? log(msg, COLORS.DIM) : null;
const logKV = (key, value, level = 'INFO') => {
  const colorMap = { INFO: COLORS.CYAN, DEBUG: COLORS.DIM, WARN: COLORS.YELLOW, OK: COLORS.GREEN, ERROR: COLORS.RED };
  const color = colorMap[level] || COLORS.RESET;
  if (level === 'DEBUG' && !VERBOSE) return;
  log(`  ${COLORS.DIM}│${COLORS.RESET} ${color}${key}${COLORS.RESET}: ${value}`);
};
const logSeparator = () => log('  ' + '─'.repeat(60), COLORS.DIM);
const logBranch = (name, decision, hint = '') => {
  const color = decision === 'OK' ? COLORS.GREEN : decision === 'WARN' ? COLORS.YELLOW : COLORS.RED;
  log(`   ${COLORS.DIM}│${COLORS.RESET} ${color}[分支: ${name}]${COLORS.RESET} ${hint}`);
};

// ===== 配置 =====
const PID_DIR = process.env.PID_DIR || '/tmp/growth-dashboard';
const PID_FILE = path.join(PID_DIR, 'backend.pid');
const HEALTH_LOG = path.join(PID_DIR, 'health.log');
const ALERT_LOG = path.join(PID_DIR, 'alerts.log');
const STOP_LOG = path.join(PID_DIR, 'stop.log');
const BACKUP_DIR = path.join(PID_DIR, 'backups');
const FRONTEND_PORT = parseInt(process.env.FRONTEND_PORT || '5173', 10);
const BACKEND_PORT = parseInt(process.env.BACKEND_PORT || '3000', 10);
const STOP_TIMEOUT_MS = parseInt(process.env.STOP_TIMEOUT_MS || '8000', 10);

// 解析命令行参数
const args = process.argv.slice(2);
const FORCE = args.includes('--force') || args.includes('-f');
const NO_BACKUP = args.includes('--no-backup');
const KEEP_LOGS = args.includes('--keep-logs');
const DRY_RUN = args.includes('--dry-run');
const VERBOSE = args.includes('--verbose') || args.includes('-v');

// ===== 本地时间工具（与 start-all.cjs 保持一致，解决时区不对等问题） =====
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

function formatDateLocal(d) {
  const pad = (n, len = 2) => String(n).padStart(len, '0');
  return `${d.getFullYear()}-${pad(d.getMonth()+1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
}
function formatDateISO(d) {
  const pad = (n, len = 2) => String(n).padStart(len, '0');
  const offset = -d.getTimezoneOffset();
  const sign = offset >= 0 ? '+' : '-';
  const oh = pad(Math.floor(Math.abs(offset) / 60));
  const om = pad(Math.abs(offset) % 60);
  return `${d.getFullYear()}-${pad(d.getMonth()+1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}.${pad(d.getMilliseconds(),3)}${sign}${oh}:${om}`;
}

// ===== 状态 =====
const startTime = Date.now();
const shutdownStart = new Date();
const stoppedProcesses = [];
const errors = [];

// ===== 工具函数 =====
function ensureDir(dir) {
  try { fs.mkdirSync(dir, { recursive: true }); } catch {}
}

function appendLog(file, content) {
  try {
    fs.appendFileSync(file, content);
  } catch (err) {
    logError(`无法写入日志 ${file}: ${err.message}`);
    errors.push(`Log write failed: ${file} (${err.message})`);
  }
}

function writeStructuredStopLog(level, category, message, meta = {}) {
  const entry = {
    '@timestamp': getLocalTime(true),
    level,
    category,
    message,
    pid: process.pid,
    hostname: os.hostname(),
    user: os.userInfo().username,
    ...meta,
  };
  appendLog(STOP_LOG, JSON.stringify(entry) + '\n');
  return entry;
}

function pad(str, len) {
  str = String(str);
  return str.length >= len ? str : str + ' '.repeat(len - str.length);
}

function readPidFile() {
  logDebug(`  ${COLORS.DIM}│${COLORS.RESET} [readPidFile] 路径: ${PID_FILE}`);

  if (!fs.existsSync(PID_FILE)) {
    logDebug(`  ${COLORS.DIM}│${COLORS.RESET} [分支: PID 文件存在性] 不存在 → 返回 null`);
    logDebug(`  ${COLORS.DIM}│${COLORS.RESET} [分支: 后续影响] 将依赖端口+进程名兜底查找`);
    return null;
  }

  try {
    const content = fs.readFileSync(PID_FILE, 'utf8').trim();
    logDebug(`  ${COLORS.DIM}│${COLORS.RESET} 文件内容: "${content}"`);

    const pid = parseInt(content, 10);
    if (Number.isNaN(pid)) {
      logError(`  ${COLORS.DIM}│${COLORS.RESET} [分支: PID 解析] 解析失败，内容非数字`);
      logError(`  ${COLORS.DIM}│${COLORS.RESET} 决策: 返回 null，将依赖兜底查找`);
      return null;
    }

    if (pid <= 0) {
      logWarn(`  ${COLORS.DIM}│${COLORS.RESET} [分支: PID 合法性] 非正整数: ${pid}`);
      logWarn(`  ${COLORS.DIM}│${COLORS.RESET} 决策: 返回 null`);
      return null;
    }

    logDebug(`  ${COLORS.DIM}│${COLORS.RESET} [分支: PID 解析] 成功: ${pid}`);
    return pid;
  } catch (err) {
    logError(`  ${COLORS.DIM}│${COLORS.RESET} [分支: PID 文件读取] 失败: ${err.message}`);
    logError(`  ${COLORS.DIM}│${COLORS.RESET} 决策: 返回 null，将依赖兜底查找`);
    errors.push(`PID file read failed: ${err.message}`);
    return null;
  }
}

function processExists(pid) {
  if (!pid || pid <= 0) {
    logDebug(`  ${COLORS.DIM}│${COLORS.RESET} [分支: PID 合法性] 无效 PID: ${pid} → false`);
    return false;
  }

  try {
    // 探测信号 0：不会真正杀进程，只检查权限和存在性
    process.kill(pid, 0);
    logDebug(`  ${COLORS.DIM}│${COLORS.RESET} [分支: 存活检测] PID ${pid} 存活 (signal 0 成功)`);
    return true;
  } catch (err) {
    if (err.code === 'EPERM') {
      // 进程存在但无权限（其他用户启动的进程）
      logDebug(`  ${COLORS.DIM}│${COLORS.RESET} [分支: 存活检测] PID ${pid} 存在但无权限 (EPERM)`);
      logDebug(`  ${COLORS.DIM}│${COLORS.RESET} [分支: 后续影响] 仍尝试 kill，可能报 EACCES`);
      return true;
    }
    if (err.code === 'ESRCH') {
      logDebug(`  ${COLORS.DIM}│${COLORS.RESET} [分支: 存活检测] PID ${pid} 不存在 (ESRCH)`);
    } else {
      logDebug(`  ${COLORS.DIM}│${COLORS.RESET} [分支: 存活检测] PID ${pid} 检测异常: ${err.code || err.message}`);
    }
    return false;
  }
}

function getProcessInfo(pid) {
  try {
    const cmd = process.platform === 'win32'
      ? `tasklist /FI "PID eq ${pid}"`
      : `ps -p ${pid} -o pid,etime,comm,args 2>/dev/null || ps -p ${pid} -o pid,comm`;
    const stdout = execSync(cmd, { encoding: 'utf8', timeout: 3000 });
    return stdout.trim();
  } catch {
    return null;
  }
}

function findProcessByPort(port) {
  // 多策略端口查找：lsof → ss → fuser → /proc
  // 注意：在某些 sandbox/容器中可能全部失效
  const strategies = [];
  logDebug(`  ${COLORS.DIM}├─${COLORS.RESET} [findProcessByPort] 端口: ${port} 启动多策略扫描`);

  // 策略 1: lsof
  logDebug(`  ${COLORS.DIM}│${COLORS.RESET} [分支: 策略 1/4] 尝试 lsof`);
  try {
    const cmd = `lsof -t -i :${port} 2>/dev/null`;
    const stdout = execSync(cmd, { encoding: 'utf8', timeout: 3000 }).trim();
    if (stdout) {
      const pids = stdout.split('\n').map(l => parseInt(l.trim(), 10)).filter(Boolean);
      if (pids.length > 0) {
        strategies.push({ source: 'lsof', pids });
        logDebug(`  ${COLORS.DIM}│${COLORS.RESET} [分支: 策略 1/4] ✓ 命中: [${pids.join(', ')}]`);
      } else {
        logDebug(`  ${COLORS.DIM}│${COLORS.RESET} [分支: 策略 1/4] 输出空`);
      }
    } else {
      logDebug(`  ${COLORS.DIM}│${COLORS.RESET} [分支: 策略 1/4] 无输出`);
    }
  } catch (e) {
    logDebug(`  ${COLORS.DIM}│${COLORS.RESET} [分支: 策略 1/4] 失败: ${e.code || e.message}`);
  }

  // 策略 2: ss (提取 pid=)
  if (strategies.length === 0) {
    logDebug(`  ${COLORS.DIM}│${COLORS.RESET} [分支: 策略 2/4] 尝试 ss (lsof 失败)`);
    try {
      const cmd = `ss -tlnp 'sport = :${port}' 2>/dev/null`;
      const stdout = execSync(cmd, { encoding: 'utf8', timeout: 3000 });
      const matches = [...stdout.matchAll(/pid=(\d+)/g)].map(m => parseInt(m[1], 10));
      if (matches.length > 0) {
        strategies.push({ source: 'ss', pids: matches });
        logDebug(`  ${COLORS.DIM}│${COLORS.RESET} [分支: 策略 2/4] ✓ 命中: [${matches.join(', ')}]`);
      } else {
        logDebug(`  ${COLORS.DIM}│${COLORS.RESET} [分支: 策略 2/4] 未匹配 pid= (可能权限不足看不到 PID)`);
      }
    } catch (e) {
      logDebug(`  ${COLORS.DIM}│${COLORS.RESET} [分支: 策略 2/4] 失败: ${e.code || e.message}`);
    }
  }

  // 策略 3: fuser
  if (strategies.length === 0) {
    logDebug(`  ${COLORS.DIM}│${COLORS.RESET} [分支: 策略 3/4] 尝试 fuser`);
    try {
      const cmd = `fuser ${port}/tcp 2>/dev/null`;
      const stdout = execSync(cmd, { encoding: 'utf8', timeout: 3000 }).trim();
      if (stdout) {
        const pids = stdout.split(/\s+/).map(s => parseInt(s, 10)).filter(Boolean);
        if (pids.length > 0) {
          strategies.push({ source: 'fuser', pids });
          logDebug(`  ${COLORS.DIM}│${COLORS.RESET} [分支: 策略 3/4] ✓ 命中: [${pids.join(', ')}]`);
        } else {
          logDebug(`  ${COLORS.DIM}│${COLORS.RESET} [分支: 策略 3/4] 输出非数字`);
        }
      } else {
        logDebug(`  ${COLORS.DIM}│${COLORS.RESET} [分支: 策略 3/4] 无输出`);
      }
    } catch (e) {
      logDebug(`  ${COLORS.DIM}│${COLORS.RESET} [分支: 策略 3/4] 失败: ${e.code || e.message}`);
    }
  }

  // 策略 4: /proc/net/tcp 解析 (Linux 通用方案)
  if (strategies.length === 0 && process.platform === 'linux') {
    logDebug(`  ${COLORS.DIM}│${COLORS.RESET} [分支: 策略 4/4] 尝试 /proc/net/tcp 解析`);
    try {
      const portHex = port.toString(16).toUpperCase().padStart(4, '0');
      logDebug(`  ${COLORS.DIM}│${COLORS.RESET} 端口十六进制: 0x${portHex}`);
      const tcp = fs.readFileSync('/proc/net/tcp', 'utf8');
      const inodes = [];
      tcp.split('\n').slice(1).forEach(line => {
        const parts = line.trim().split(/\s+/);
        if (parts.length < 10) return;
        const local = parts[1]; // 格式 IP:PORT
        const state = parts[3]; // 0A = LISTEN
        if (state === '0A' && local.endsWith(':' + portHex)) {
          inodes.push(parts[9]);
        }
      });

      if (inodes.length === 0) {
        logDebug(`  ${COLORS.DIM}│${COLORS.RESET} [分支: 策略 4/4] /proc/net/tcp 中无 LISTEN 端口匹配`);
      } else {
        logDebug(`  ${COLORS.DIM}│${COLORS.RESET} 找到 ${inodes.length} 个匹配的 inode`);

        const pids = new Set();
        const procDirs = fs.readdirSync('/proc').filter(d => /^\d+$/.test(d));
        logDebug(`  ${COLORS.DIM}│${COLORS.RESET} 扫描 ${procDirs.length} 个 /proc/[pid] 目录`);

        for (const fdDir of procDirs) {
          try {
            const fdList = fs.readdirSync(`/proc/${fdDir}/fd`);
            for (const fd of fdList) {
              try {
                const link = fs.readlinkSync(`/proc/${fdDir}/fd/${fd}`);
                if (link.startsWith('socket:[')) {
                  const inode = link.match(/\[(\d+)\]/)?.[1];
                  if (inode && inodes.includes(inode)) {
                    pids.add(parseInt(fdDir, 10));
                    break; // 找到该 PID 的一个 socket 即可
                  }
                }
              } catch {}
            }
          } catch {}
        }

        if (pids.size > 0) {
          strategies.push({ source: '/proc', pids: [...pids] });
          logDebug(`  ${COLORS.DIM}│${COLORS.RESET} [分支: 策略 4/4] ✓ 命中: [${[...pids].join(', ')}]`);
        } else {
          logDebug(`  ${COLORS.DIM}│${COLORS.RESET} [分支: 策略 4/4] inode 未对应到任何 PID (可能是 root 进程)`);
        }
      }
    } catch (e) {
      logDebug(`  ${COLORS.DIM}│${COLORS.RESET} [分支: 策略 4/4] 失败: ${e.code || e.message}`);
    }
  }

  if (strategies.length === 0) {
    logDebug(`  ${COLORS.DIM}├─${COLORS.RESET} [findProcessByPort] 端口 ${port} 无占用 (4 策略全部失败/无结果)`);
    return [];
  }

  const winner = strategies[0];
  logDebug(`  ${COLORS.DIM}├─${COLORS.RESET} [findProcessByPort] 使用策略: ${winner.source} → PIDs: [${winner.pids.join(', ')}]`);
  return winner.pids;
}

function findNodeProcesses(namePattern) {
  logDebug(`  ${COLORS.DIM}│${COLORS.RESET} [findNodeProcesses] 模式: "${namePattern}"`);

  try {
    const cmd = process.platform === 'win32'
      ? `wmic process where "name='node.exe'" get ProcessId,CommandLine /format:list`
      : `pgrep -af "${namePattern}" 2>/dev/null`;
    logDebug(`  ${COLORS.DIM}│${COLORS.RESET} 命令: ${cmd}`);

    const stdout = execSync(cmd, { encoding: 'utf8', timeout: 5000 }).trim();
    if (!stdout) {
      logDebug(`  ${COLORS.DIM}│${COLORS.RESET} [分支: pgrep 输出] 空 (无匹配进程)`);
      return [];
    }

    const lines = stdout.split('\n').filter(l => l.includes(namePattern));
    logDebug(`  ${COLORS.DIM}│${COLORS.RESET} [分支: pgrep 解析] ${lines.length} 行匹配`);
    return lines;
  } catch (e) {
    logDebug(`  ${COLORS.DIM}│${COLORS.RESET} [分支: pgrep 执行] 失败: ${e.code || e.message}`);
    logDebug(`  ${COLORS.DIM}│${COLORS.RESET} [分支: 后续影响] 兜底查找可能漏掉进程`);
    return [];
  }
}

function sleep(ms) {
  return new Promise(resolve => setTimeout(resolve, ms));
}

async function stopProcess(pid, label, force = false) {
  logDebug(`  ${COLORS.DIM}├─${COLORS.RESET} [stopProcess] pid=${pid}, label="${label}", force=${force}`);

  // 决策点 1: 进程是否存在
  if (!processExists(pid)) {
    logDebug(`  ${COLORS.DIM}│${COLORS.RESET} [分支: 进程存活] PID ${pid} 不存在 → 跳过`);
    logWarn(`  ${COLORS.DIM}│${COLORS.RESET} [分支: 决策] PID ${pid} (${label}) 已不存在 ${COLORS.DIM}(无需停止)${COLORS.RESET}`);
    return { ok: true, skipped: true };
  }
  logDebug(`  ${COLORS.DIM}│${COLORS.RESET} [分支: 进程存活] PID ${pid} 存在 → 继续停止`);

  const info = getProcessInfo(pid);
  log(`  ├─ 停止 ${label} (PID ${pid})`, COLORS.YELLOW);
  if (VERBOSE && info) {
    log(`  │  ${COLORS.DIM}${info.split('\n').join('\n  │  ')}${COLORS.RESET}`);
  }

  const result = { pid, label, signal: null, time: 0, error: null, force };
  const t0 = Date.now();

  try {
    // 决策点 2: 停止方式 (DRY-RUN / SIGKILL / SIGTERM 三选一)
    if (DRY_RUN) {
      log(`  │  ${COLORS.CYAN}[分支: 停止方式] DRY-RUN 模式 ${COLORS.RESET}${COLORS.DIM}→ 仅模拟，不发信号${COLORS.RESET}`);
      result.signal = 'DRY-RUN';
    } else if (force) {
      log(`  │  ${COLORS.YELLOW}[分支: 停止方式] 强制模式 ${COLORS.RESET}${COLORS.DIM}→ 直接 SIGKILL${COLORS.RESET}`);
      process.kill(pid, 'SIGKILL');
      result.signal = 'SIGKILL';
    } else {
      // 默认：先优雅后强制的两步策略
      log(`  │  ${COLORS.GREEN}[分支: 停止方式] 优雅模式 ${COLORS.RESET}${COLORS.DIM}→ SIGTERM，超时 ${STOP_TIMEOUT_MS}ms 后升级到 SIGKILL${COLORS.RESET}`);
      process.kill(pid, 'SIGTERM');
      result.signal = 'SIGTERM';

      // 决策点 3: 等待优雅退出
      const deadline = Date.now() + STOP_TIMEOUT_MS;
      let waitRounds = 0;
      while (Date.now() < deadline && processExists(pid)) {
        await sleep(200);
        waitRounds++;
      }

      if (processExists(pid)) {
        log(`  │  ${COLORS.YELLOW}[分支: 优雅退出判定] ${STOP_TIMEOUT_MS}ms 内未退出 (等了 ${waitRounds} 轮)${COLORS.RESET}`);
        log(`  │  ${COLORS.YELLOW}[分支: 信号升级] → 升级到 SIGKILL${COLORS.RESET}`);
        process.kill(pid, 'SIGKILL');
        result.signal = 'SIGKILL (升级)';

        // 再等一小段时间确认
        const k = Date.now() + 2000;
        let killRounds = 0;
        while (Date.now() < k && processExists(pid)) {
          await sleep(100);
          killRounds++;
        }

        if (processExists(pid)) {
          log(`  │  ${COLORS.RED}[分支: SIGKILL 判定] 又等了 ${killRounds} 轮 (${killRounds * 100}ms) 仍未退出${COLORS.RESET}`);
          log(`  │  ${COLORS.RED}[分支: 诊断] 进程可能僵死或无权限${COLORS.RESET}`);
        } else {
          log(`  │  ${COLORS.GREEN}[分支: SIGKILL 判定] ${killRounds} 轮后退出 ${COLORS.RESET}`);
        }
      } else {
        log(`  │  ${COLORS.GREEN}[分支: 优雅退出判定] ${waitRounds} 轮 (${waitRounds * 200}ms) 内退出${COLORS.RESET}`);
      }
    }

    // 决策点 4: 最终存活确认
    const stillAlive = processExists(pid);
    if (stillAlive && !DRY_RUN) {
      result.error = '进程仍然存活';
      result.ok = false;
      logError(`  └─ ✗ ${label} 仍存活 ${COLORS.DIM}(可能为僵死进程或权限不足)${COLORS.RESET}`);
      logError(`  ${COLORS.DIM}│${COLORS.RESET} [分支: 最终决策] ❌ 停止失败`);
      logError(`  ${COLORS.DIM}│${COLORS.RESET} 排查建议:`);
      logError(`  ${COLORS.DIM}│${COLORS.RESET}   1. 检查权限: kill -0 ${pid} 2>&1`);
      logError(`  ${COLORS.DIM}│${COLORS.RESET}   2. 查看进程: ps -p ${pid} -o pid,stat,wchan,args`);
      logError(`  ${COLORS.DIM}│${COLORS.RESET}   3. 强制杀: sudo kill -9 ${pid}`);
    } else {
      result.ok = true;
      result.time = Date.now() - t0;
      const successReason = DRY_RUN ? '演练模式' : `已停止 ${result.signal}`;
      logSuccess(`  └─ ✓ ${label} ${successReason} ${COLORS.DIM}(${result.time}ms)${COLORS.RESET}`);
      stoppedProcesses.push(result);
    }
  } catch (err) {
    result.error = err.message;
    result.ok = false;
    result.time = Date.now() - t0;

    logError(`  └─ ✗ 停止 ${label} 失败: ${err.message}`);

    // 错误码诊断
    if (err.code === 'ESRCH') {
      logError(`  ${COLORS.DIM}│${COLORS.RESET} [分支: 错误码] ESRCH = 进程不存在 (期间可能已退出)`);
    } else if (err.code === 'EPERM') {
      logError(`  ${COLORS.DIM}│${COLORS.RESET} [分支: 错误码] EPERM = 权限不足 (需 sudo 或同用户)`);
      logError(`  ${COLORS.DIM}│${COLORS.RESET} 解决方案: sudo -E stop-all 或 sudo kill -TERM ${pid}`);
    } else if (err.code === 'EACCES') {
      logError(`  ${COLORS.DIM}│${COLORS.RESET} [分支: 错误码] EACCES = 访问被拒`);
    } else {
      logError(`  ${COLORS.DIM}│${COLORS.RESET} [分支: 错误码] ${err.code || '未知'} = ${err.message}`);
    }

    errors.push(`Stop ${label} (PID ${pid}) failed: ${err.message}`);
  }

  return result;
}

function backupLog(srcFile, destName) {
  if (!fs.existsSync(srcFile)) {
    logDebug(`  ${COLORS.DIM}│${COLORS.RESET} [分支: 源文件存在] ${path.basename(srcFile)} 不存在 → 跳过备份`);
    return null;
  }
  ensureDir(BACKUP_DIR);

  const ts = getLocalTime().replace(/[:.]/g, '-').replace(/\s/g, 'T');
  const dest = path.join(BACKUP_DIR, `${ts}_${destName}`);

  try {
    fs.copyFileSync(srcFile, dest);
    const size = fs.statSync(dest).size;
    logDebug(`  ${COLORS.DIM}│${COLORS.RESET} [分支: 备份执行] 源 ${size} bytes → ${path.basename(dest)}`);
    logInfo(`  ✓ 备份 ${path.basename(srcFile)} → ${path.basename(dest)} ${COLORS.DIM}(${size} bytes)${COLORS.RESET}`);
    return dest;
  } catch (err) {
    logError(`  ✗ 备份失败: ${err.message}`);
    logError(`  ${COLORS.DIM}│${COLORS.RESET} [分支: 错误码] ${err.code || '未知'} - 排查: 检查备份目录权限`);
    errors.push(`Backup failed: ${srcFile} (${err.message})`);
    return null;
  }
}

function cleanStaleProcesses() {
  logStep('SCAN-DETAIL', '多策略进程扫描 (lsof → ss → fuser → /proc)');
  logDebug(`  ${COLORS.DIM}├─${COLORS.RESET} [cleanStaleProcesses] 端口: ${BACKEND_PORT}(后端) + ${FRONTEND_PORT}(前端)`);
  logDebug(`  ${COLORS.DIM}├─${COLORS.RESET} [cleanStaleProcesses] 进程名: vite, server/dist/index`);

  // 通过端口查找
  logDebug(`  ${COLORS.DIM}├─${COLORS.RESET} [分支: 扫描策略] 多源: 端口×2 + 进程名×2`);
  const portProcesses = [
    ...findProcessByPort(BACKEND_PORT).map(pid => ({ pid, source: `port:${BACKEND_PORT}` })),
    ...findProcessByPort(FRONTEND_PORT).map(pid => ({ pid, source: `port:${FRONTEND_PORT}` })),
  ];
  logDebug(`  ${COLORS.DIM}├─${COLORS.RESET} 端口扫描: ${portProcesses.length} 个进程`);

  // 通过进程名查找（兜底）
  const viteProcs = findNodeProcesses('vite').map(line => {
    const m = line.match(/^(\d+)/);
    return m ? { pid: parseInt(m[1], 10), source: 'name:vite' } : null;
  }).filter(Boolean);
  logDebug(`  ${COLORS.DIM}├─${COLORS.RESET} Vite 进程名: ${viteProcs.length} 个`);

  const serverProcs = findNodeProcesses('server/dist/index').map(line => {
    const m = line.match(/^(\d+)/);
    return m ? { pid: parseInt(m[1], 10), source: 'name:server' } : null;
  }).filter(Boolean);
  logDebug(`  ${COLORS.DIM}├─${COLORS.RESET} Server 进程名: ${serverProcs.length} 个`);

  const allFound = [...portProcesses, ...viteProcs, ...serverProcs];
  logDebug(`  ${COLORS.DIM}├─${COLORS.RESET} 合并去重前: ${allFound.length} 个`);

  // 去重
  const seen = new Set();
  const unique = allFound.filter(p => {
    if (seen.has(p.pid)) return false;
    seen.add(p.pid);
    return true;
  });
  logDebug(`  ${COLORS.DIM}├─${COLORS.RESET} 合并去重后: ${unique.length} 个`);

  if (unique.length === 0) {
    logDebug(`  ${COLORS.DIM}└─${COLORS.RESET} [分支: 扫描结果决策] 未发现残留进程`);
    log('  未发现相关残留进程', COLORS.DIM);
  } else {
    logDebug(`  ${COLORS.DIM}└─${COLORS.RESET} [分支: 扫描结果决策] 发现 ${unique.length} 个残留进程`);
    log(`  发现 ${unique.length} 个相关进程：`, COLORS.YELLOW);
    unique.forEach(p => {
      log(`    PID ${pad(p.pid, 6)} (来源: ${p.source})`, COLORS.DIM);
    });
  }

  return unique;
}

// ===== 主流程 =====
async function main() {
  console.log('');
  log('╔════════════════════════════════════════════════════════╗', COLORS.CYAN);
  log('║       🛑  GrowthDashboard 一键关闭 v1.0              ║', COLORS.CYAN);
  log('╚════════════════════════════════════════════════════════╝', COLORS.CYAN);
  console.log('');

  // 启动决策信息
  logStep('INFO', `PID 目录: ${PID_DIR}`);
  logKV('PID 文件', PID_FILE, 'INFO');
  logKV('后端端口', String(BACKEND_PORT), 'INFO');
  logKV('前端端口', String(FRONTEND_PORT), 'INFO');
  logKV('优雅超时', `${STOP_TIMEOUT_MS}ms`, 'INFO');
  logKV('当前用户', os.userInfo().username, 'INFO');
  logKV('主机', os.hostname(), 'INFO');
  logKV('平台', `${process.platform}/${process.arch}`, 'INFO');
  logKV('Node', process.version, 'INFO');

  if (FORCE) logWarn('⚠️  强制模式 (跳过优雅等待)');
  if (DRY_RUN) logWarn('🔍 演练模式 (不会真的杀进程)');
  if (NO_BACKUP) logWarn('⏭  跳过日志备份');
  if (KEEP_LOGS) logWarn('📁 保留所有日志');
  if (VERBOSE) logInfo('🔬 详细模式 (含 DEBUG 日志)');
  console.log('');

  ensureDir(PID_DIR);

  // 1. 读取主 PID
  logStep('PID', '读取后端 PID 文件...');
  const t1 = Date.now();
  const mainPid = readPidFile();
  if (mainPid) {
    const alive = processExists(mainPid);
    logInfo(`  ${COLORS.DIM}│${COLORS.RESET} 主后端 PID: ${mainPid} ${alive ? COLORS.GREEN + '● 活跃' + COLORS.RESET : COLORS.RED + '○ 僵死' + COLORS.RESET}`);
    logDebug(`  ${COLORS.DIM}│${COLORS.RESET} [分支: PID 状态] ${alive ? 'alive' : 'stale'}`);
  } else {
    logWarn(`  ${COLORS.DIM}│${COLORS.RESET} [分支: PID 读取] 失败或文件不存在: ${PID_FILE}`);
    logDebug(`  ${COLORS.DIM}│${COLORS.RESET} [分支: 后续影响] 主进程终止将跳过，仅依赖端口+进程名兜底`);
  }
  logDebug(`  ${COLORS.DIM}└─${COLORS.RESET} 步骤 1 耗时: ${Date.now() - t1}ms`);
  console.log('');

  // 2. 扫描残留进程
  logStep('SCAN', '步骤 2/11: 扫描残留进程...');
  const t2 = Date.now();
  cleanStaleProcesses();
  logDebug(`  ${COLORS.DIM}└─${COLORS.RESET} 步骤 2 耗时: ${Date.now() - t2}ms`);
  console.log('');

  // 3. 停止主进程
  logStep('STOP', '开始停止服务...');
  if (mainPid && processExists(mainPid)) {
    logDebug(`  ${COLORS.DIM}├─${COLORS.RESET} [分支: 主进程停止] PID ${mainPid} 存活 → stopProcess`);
    await stopProcess(mainPid, '后端主进程', FORCE);
  } else if (mainPid) {
    logWarn(`  ${COLORS.DIM}├─${COLORS.RESET} [分支: 主进程停止] 跳过：主 PID ${mainPid} 已不存在 (僵死)`);
  } else {
    logDebug(`  ${COLORS.DIM}├─${COLORS.RESET} [分支: 主进程停止] 跳过：无主 PID`);
  }

  // 4. 停止端口占用进程
  logStep('PORT', '停止端口占用进程...');
  const portPids = [
    ...new Set([
      ...findProcessByPort(BACKEND_PORT),
      ...findProcessByPort(FRONTEND_PORT),
    ]),
  ];
  logDebug(`  ${COLORS.DIM}├─${COLORS.RESET} [分支: 端口扫描] 找到 ${portPids.length} 个唯一 PID`);
  logDebug(`  ${COLORS.DIM}├─${COLORS.RESET} [分支: 过滤] 排除已处理的主 PID ${mainPid || '(none)'} 和当前 PID ${process.pid}`);

  for (const pid of portPids) {
    if (pid === mainPid) {
      logDebug(`  ${COLORS.DIM}│${COLORS.RESET} [分支: 去重] PID ${pid} = 主 PID，已在步骤 3 处理，跳过`);
      continue;
    }
    if (pid === process.pid) {
      logDebug(`  ${COLORS.DIM}│${COLORS.RESET} [分支: 自保护] PID ${pid} = stop-all 自身，跳过`);
      continue;
    }
    const label = pid === findProcessByPort(FRONTEND_PORT)[0] ? '前端进程' : '后端进程';
    await stopProcess(pid, `${label} (端口)`, FORCE);
  }

  // 5. 兜底：通过名字
  logStep('NAME', '兜底：通过进程名查找...');
  const vitePids = findNodeProcesses('vite')
    .map(l => parseInt(l.match(/^(\d+)/)?.[1] || '0', 10))
    .filter(p => p && p !== process.pid);
  logDebug(`  ${COLORS.DIM}├─${COLORS.RESET} [分支: Vite 兜底] 找到 ${vitePids.length} 个 PID`);
  for (const pid of vitePids) {
    await stopProcess(pid, 'Vite (兜底)', FORCE);
  }

  const serverPids = findNodeProcesses('server/dist/index')
    .map(l => parseInt(l.match(/^(\d+)/)?.[1] || '0', 10))
    .filter(p => p && p !== process.pid);
  logDebug(`  ${COLORS.DIM}├─${COLORS.RESET} [分支: Server 兜底] 找到 ${serverPids.length} 个 PID`);
  for (const pid of serverPids) {
    await stopProcess(pid, 'Server (兜底)', FORCE);
  }

  console.log('');

  // 6. 清理 PID 文件
  logStep('CLEAN', '清理临时文件...');
  logDebug(`  ${COLORS.DIM}├─${COLORS.RESET} [分支: PID 文件清理] 路径: ${PID_FILE}`);
  if (fs.existsSync(PID_FILE)) {
    if (DRY_RUN) {
      logInfo(`  ${COLORS.DIM}│${COLORS.RESET} [分支: DRY-RUN] 跳过删除 ${PID_FILE}`);
    } else {
      try {
        fs.unlinkSync(PID_FILE);
        logSuccess(`  ${COLORS.DIM}│${COLORS.RESET} [分支: PID 删除] ✓ ${path.basename(PID_FILE)}`);
      } catch (err) {
        logError(`  ${COLORS.DIM}│${COLORS.RESET} ✗ 删除失败: ${err.message}`);
        logError(`  ${COLORS.DIM}│${COLORS.RESET} [分支: 错误码] ${err.code || '未知'} - 可能权限不足`);
        errors.push(`PID cleanup failed: ${err.message}`);
      }
    }
  } else {
    log(`  ${COLORS.DIM}│${COLORS.RESET} [分支: PID 存在性] 文件不存在，跳过`, COLORS.DIM);
  }

  // 7. 备份日志
  if (!NO_BACKUP) {
    logStep('BACKUP', '备份关键日志...');
    logDebug(`  ${COLORS.DIM}├─${COLORS.RESET} [分支: 备份决策] 启用 (备份目录: ${BACKUP_DIR})`);
    if (fs.existsSync(HEALTH_LOG)) {
      backupLog(HEALTH_LOG, 'health.log');
    } else {
      logDebug(`  ${COLORS.DIM}├─${COLORS.RESET} [分支: health.log] 不存在，跳过`);
    }
    if (fs.existsSync(ALERT_LOG)) {
      backupLog(ALERT_LOG, 'alerts.log');
    } else {
      logDebug(`  ${COLORS.DIM}└─${COLORS.RESET} [分支: alerts.log] 不存在，跳过`);
    }
  } else {
    logStep('BACKUP', '跳过 (--no-backup)');
    logDebug(`  ${COLORS.DIM}└─${COLORS.RESET} [分支: 备份决策] --no-backup，跳过所有备份`);
  }

  // 8. 关闭事件追加
  logStep('EVENT', '追加关闭事件到 health.log...');
  if (fs.existsSync(HEALTH_LOG) && !KEEP_LOGS) {
    if (DRY_RUN) {
      logInfo(`  ${COLORS.DIM}│${COLORS.RESET} [分支: DRY-RUN] 跳过追加 MONITOR_STOPPED`);
    } else {
      try {
        appendLog(HEALTH_LOG, `${getLocalTime(true)} MONITOR_STOPPED_BY stop-all.cjs (pid=${process.pid})\n`);
        logDebug(`  ${COLORS.DIM}│${COLORS.RESET} [分支: 事件追加] 写入 MONITOR_STOPPED 标记`);
      } catch (e) {
        logError(`  ${COLORS.DIM}│${COLORS.RESET} 追加失败: ${e.message}`);
      }
    }
  } else {
    if (!fs.existsSync(HEALTH_LOG)) {
      logDebug(`  ${COLORS.DIM}│${COLORS.RESET} [分支: health.log 存在性] 不存在，跳过`);
    } else {
      logDebug(`  ${COLORS.DIM}│${COLORS.RESET} [分支: KEEP_LOGS] 保留所有日志，跳过追加`);
    }
  }

  // 9. 结构化停止日志
  logStep('LOG', '写入结构化停止日志...');
  const totalTime = Date.now() - startTime;
  const shutdownEnd = new Date();
  logDebug(`  ${COLORS.DIM}├─${COLORS.RESET} [分支: 日志级别决策] errors=${errors.length} → ${errors.length === 0 ? 'INFO' : 'ERROR'}`);

  const summary = {
    shutdownStart: formatDateISO(shutdownStart),
    shutdownEnd: formatDateISO(shutdownEnd),
    durationMs: totalTime,
    force: FORCE,
    dryRun: DRY_RUN,
    stoppedCount: stoppedProcesses.length,
    errorCount: errors.length,
    stoppedProcesses: stoppedProcesses.map(p => ({
      pid: p.pid,
      label: p.label,
      signal: p.signal,
      timeMs: p.time,
      ok: p.ok,
      error: p.error,
    })),
    errors,
    triggeredBy: {
      user: os.userInfo().username,
      pid: process.pid,
      hostname: os.hostname(),
      platform: process.platform,
      arch: process.arch,
      nodeVersion: process.version,
    },
  };

  if (DRY_RUN) {
    logInfo(`  ${COLORS.DIM}│${COLORS.RESET} [分支: DRY-RUN] 跳过 stop.log 写入`);
  } else {
    writeStructuredStopLog(
      errors.length === 0 ? 'INFO' : 'ERROR',
      'SHUTDOWN',
      `关闭完成: ${stoppedProcesses.length} 个进程, ${errors.length} 个错误`,
      summary
    );
    logSuccess(`  ${COLORS.DIM}│${COLORS.RESET} [分支: 日志写入] ✓ ${STOP_LOG}`);
  }

  // 10. 最终摘要
  logSeparator();
  console.log('');
  log('╔════════════════════════════════════════════════════════╗', COLORS.CYAN);
  log('║  📊  关闭摘要                                          ║', COLORS.CYAN);
  log('╠════════════════════════════════════════════════════════╣', COLORS.CYAN);
  log(`║  开始时间:   ${pad(formatDateLocal(shutdownStart), 39)}║`, COLORS.RESET);
  log(`║  结束时间:   ${pad(formatDateLocal(shutdownEnd), 39)}║`, COLORS.RESET);
  log(`║  总耗时:     ${pad(totalTime + 'ms', 39)}║`, COLORS.RESET);
  log(`║  停止进程:   ${pad(stoppedProcesses.length + ' 个', 39)}║`, COLORS.RESET);
  log(`║  错误数:     ${pad(errors.length + ' 个', 39)}║`, errors.length > 0 ? COLORS.RED : COLORS.RESET);
  log(`║  主机:       ${pad(os.hostname(), 39)}║`, COLORS.RESET);
  log(`║  触发用户:   ${pad(os.userInfo().username, 39)}║`, COLORS.RESET);
  log('╚════════════════════════════════════════════════════════╝', COLORS.CYAN);
  console.log('');

  if (stoppedProcesses.length > 0) {
    log('停止的进程：', COLORS.BOLD);
    stoppedProcesses.forEach(p => {
      const status = p.ok ? `${COLORS.GREEN}✓${COLORS.RESET}` : `${COLORS.RED}✗${COLORS.RESET}`;
      log(`  ${status}  PID ${pad(p.pid, 6)} ${pad(p.label, 25)} ${pad(p.signal, 15)} ${COLORS.DIM}${p.time}ms${COLORS.RESET}`);
    });
    console.log('');
  }

  if (errors.length > 0) {
    log('发生的错误：', COLORS.RED);
    errors.forEach((e, i) => {
      log(`  ${i + 1}. ${e}`, COLORS.RED);
    });
    console.log('');
  }

  // 11. 健康状态 - 决策点
  logStep('HEALTH', '最终健康状态判定...');
  logDebug(`  ${COLORS.DIM}├─${COLORS.RESET} [分支: 状态决策] errors=${errors.length}, stopped=${stoppedProcesses.length}`);

  if (errors.length === 0 && stoppedProcesses.length > 0) {
    logBranch('结果', 'OK', 'errors=0 && stopped>0 → 全部成功');
    logSuccess('🎉 所有服务已成功关闭');
  } else if (errors.length === 0 && stoppedProcesses.length === 0) {
    logBranch('结果', 'WARN', 'errors=0 && stopped=0 → 无服务在运行');
    logWarn('⚠️  没有发现运行中的服务（可能已经关闭）');
  } else {
    logBranch('结果', 'ERROR', 'errors>0 → 有错误');
    logError('❌ 关闭过程中出现错误，请检查日志');
  }

  console.log('');
  logInfo(`📁 日志位置: ${STOP_LOG}`);
  if (!NO_BACKUP && fs.existsSync(BACKUP_DIR)) {
    const backups = fs.readdirSync(BACKUP_DIR);
    logInfo(`📦 备份数量: ${backups.length} 个 (在 ${BACKUP_DIR})`);
  }
  console.log('');

  // 退出码决策
  const exitCode = errors.length > 0 ? 1 : 0;
  logDebug(`  ${COLORS.DIM}├─${COLORS.RESET} [分支: 退出码] errors=${errors.length} → exit code = ${exitCode}`);
  process.exit(exitCode);
}

// 优雅自身信号处理
process.on('SIGINT', () => {
  logError('\n⚠️  收到 SIGINT，中断关闭流程');
  process.exit(130);
});
process.on('uncaughtException', (err) => {
  logError(`未捕获异常: ${err.message}`);
  logError(err.stack || '');
  errors.push(`Uncaught: ${err.message}`);
  writeStructuredStopLog('ERROR', 'SHUTDOWN', '关闭脚本异常终止', { error: err.message, stack: err.stack });
  process.exit(2);
});

main().catch(err => {
  logError(`主流程失败: ${err.message}`);
  logError(err.stack || '');
  process.exit(2);
});
