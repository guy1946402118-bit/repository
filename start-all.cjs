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

function log(msg, color = COLORS.WHITE) {
  console.log(color + msg + COLORS.RESET);
}

function logError(msg) {
  console.log(COLORS.RED + msg + COLORS.RESET);
}

function logSuccess(msg) {
  console.log(COLORS.GREEN + msg + COLORS.RESET);
}

function logInfo(msg) {
  console.log(COLORS.CYAN + msg + COLORS.RESET);
}

function logWarning(msg) {
  console.log(COLORS.YELLOW + msg + COLORS.RESET);
}

function logDebug(msg) {
  console.log(COLORS.DIM + msg + COLORS.RESET);
}

function logStep(step, msg) {
  const ts = new Date().toISOString().replace('T', ' ').slice(0, 19);
  console.log(`${COLORS.DIM}${ts}${COLORS.RESET} ${COLORS.BLUE}[${step}]${COLORS.RESET} ${msg}`);
}

function delay(ms) {
  return new Promise(resolve => setTimeout(resolve, ms));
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
    const server = net.createServer();
    
    server.once('error', (err) => {
      if (err.code === 'EADDRINUSE') {
        logError(`端口 ${port} 已被占用 (${serviceName})`);
        
        try {
          const result = execSync(`lsof -i :${port} 2>/dev/null | head -5`, { encoding: 'utf-8' });
          if (result.trim()) {
            logDebug(`  占用详情:\n${result.split('\n').map(l => '    ' + l).join('\n')}`);
          }
        } catch {}
        
        logDebug(`  提示: 使用 'kill $(lsof -t -i :${port})' 终止占用进程`);
        resolve(false);
      } else {
        logWarning(`端口 ${port} 检测异常: ${err.message}`);
        resolve(true);
      }
    });
    
    server.once('listening', () => {
      server.close();
      logDebug(`  端口 ${port} 可用 (${serviceName})`);
      resolve(true);
    });
    
    server.listen(port);
  });
}

async function checkPorts() {
  logStep('PORTS', '检查端口占用...');
  
  const backendPort = 3000;
  const frontendPort = 5173;
  
  logDebug(`  后端端口: ${backendPort}`);
  logDebug(`  前端端口: ${frontendPort}`);
  
  const backendOk = await checkPort(backendPort, '后端');
  const frontendOk = await checkPort(frontendPort, '前端');
  
  if (backendOk && frontendOk) {
    logSuccess('✅ 端口检查通过');
    return true;
  } else {
    logError('❌ 端口检查失败，请先释放被占用的端口');
    if (!backendOk) {
      logInfo(`  提示: 使用 'kill $(lsof -t -i :${backendPort})' 终止占用 ${backendPort} 端口的进程`);
    }
    if (!frontendOk) {
      logInfo(`  提示: 使用 'kill $(lsof -t -i :${frontendPort})' 终止占用 ${frontendPort} 端口的进程`);
    }
    return false;
  }
}

function checkEnvironment() {
  logStep('ENV', '检查运行环境...');
  
  const nodeVersion = process.version;
  const npmVersion = execSync('npm --version', { encoding: 'utf-8' }).trim();
  const platform = os.platform();
  const arch = os.arch();
  const cwd = process.cwd();
  
  logDebug(`  Node.js: ${nodeVersion}`);
  logDebug(`  npm: ${npmVersion}`);
  logDebug(`  Platform: ${platform} (${arch})`);
  logDebug(`  CWD: ${cwd}`);
  logDebug(`  Local IP: ${LOCAL_IP}`);
  
  const nodeMajor = parseInt(nodeVersion.slice(1).split('.')[0]);
  if (nodeMajor < 18) {
    logWarning(`⚠️  Node.js 版本过低 (需要 >= 18)，当前: ${nodeVersion}`);
    return false;
  }
  
  logSuccess(`✅ 环境检查通过 (Node ${nodeVersion}, npm ${npmVersion})`);
  return true;
}

function checkFiles() {
  logStep('FILES', '检查项目文件...');
  
  const requiredFiles = [
    { path: './package.json', desc: '前端配置' },
    { path: './server/package.json', desc: '后端配置' },
    { path: './server/prisma/schema.prisma', desc: '数据库模型' },
    { path: './server/.env', desc: '后端环境变量' },
    { path: './vite.config.ts', desc: 'Vite 配置' },
  ];
  
  let allExist = true;
  
  for (const file of requiredFiles) {
    const fullPath = path.join(process.cwd(), file.path);
    if (fs.existsSync(fullPath)) {
      const stat = fs.statSync(fullPath);
      logDebug(`  ✓ ${file.path} (${stat.size} bytes)`);
    } else {
      logWarning(`  ✗ ${file.path} (${file.desc}) - 不存在`);
      allExist = false;
    }
  }
  
  if (fs.existsSync('./server/.env')) {
    const envContent = fs.readFileSync('./server/.env', 'utf-8');
    const hasJwtSecret = envContent.includes('JWT_SECRET');
    const hasDbUrl = envContent.includes('DATABASE_URL');
    logDebug(`  .env 配置: JWT_SECRET=${hasJwtSecret ? '✓' : '✗'}, DATABASE_URL=${hasDbUrl ? '✓' : '✗'}`);
  }
  
  if (allExist) {
    logSuccess('✅ 项目文件检查通过');
  } else {
    logWarning('⚠️  部分文件缺失，可能影响启动');
  }
  
  return allExist;
}

function checkDatabase() {
  logStep('DB', '检查数据库...');
  
  const dbPath = path.join(process.cwd(), 'server', 'data', 'dev.db');
  if (fs.existsSync(dbPath)) {
    const stat = fs.statSync(dbPath);
    logDebug(`  数据库文件: ${dbPath} (${(stat.size / 1024).toFixed(2)} KB)`);
    logSuccess('✅ 数据库文件存在');
    return true;
  } else {
    logWarning('⚠️  数据库文件不存在，将自动创建');
    return false;
  }
}

async function checkAndBuildBackend() {
  logStep('BUILD', '检查后端编译状态...');
  
  const distPath = './server/dist/index.js';
  const tsconfigPath = './server/tsconfig.json';
  
  if (fs.existsSync(tsconfigPath)) {
    const tsconfig = JSON.parse(fs.readFileSync(tsconfigPath, 'utf-8'));
    logDebug(`  TypeScript 配置: ${tsconfigPath}`);
  }
  
  if (!fs.existsSync(distPath)) {
    logWarning(`⚠️  后端未编译，正在编译...`);
    logInfo(`📦 运行: npm run build (in server/)`);
    logDebug(`  工作目录: ${path.join(process.cwd(), 'server')}`);
    
    const buildStartTime = Date.now();
    
    return new Promise((resolve, reject) => {
      const build = exec('npm run build', { cwd: './server' }, (error, stdout, stderr) => {
        const buildTime = Date.now() - buildStartTime;
        
        if (error) {
          logError(`❌ 后端编译失败 (${buildTime}ms)`);
          logError(`   错误: ${error.message}`);
          if (stderr) {
            logError(`   详情: ${stderr.slice(0, 500)}`);
          }
          reject(error);
          return;
        }
        
        logSuccess(`✅ 后端编译成功 (${buildTime}ms)`);
        
        if (fs.existsSync(distPath)) {
          const stat = fs.statSync(distPath);
          logDebug(`  输出文件: ${distPath} (${stat.size} bytes)`);
        }
        
        resolve();
      });
      
      build.stdout.on('data', (data) => {
        const lines = data.toString().split('\n').filter(l => l.trim());
        lines.forEach(line => {
          if (line.includes('error') || line.includes('Error')) {
            logError(`  [tsc] ${line}`);
          } else {
            logDebug(`  [tsc] ${line}`);
          }
        });
      });
      
      build.stderr.on('data', (data) => {
        const lines = data.toString().split('\n').filter(l => l.trim());
        lines.forEach(line => {
          if (line.includes('error')) {
            logError(`  [tsc] ${line}`);
          }
        });
      });
    });
  } else {
    const stat = fs.statSync(distPath);
    const mtime = stat.mtime.toLocaleString('zh-CN');
    logDebug(`  已编译: ${distPath}`);
    logDebug(`  大小: ${stat.size} bytes, 修改时间: ${mtime}`);
    logSuccess(`✅ 后端已编译`);
  }
}

async function startBackend() {
  logStep('BACKEND', '启动后端服务...');
  
  const backendStartTime = Date.now();
  
  logDebug(`  命令: node server/dist/index.js`);
  logDebug(`  端口: 3000`);
  logDebug(`  主机: 0.0.0.0`);
  
  // 收集后端错误输出
  let stderrData = '';
  let stdoutData = '';
  
  const backend = spawn('node', ['server/dist/index.js'], {
    cwd: process.cwd(),
    shell: true,
    stdio: ['inherit', 'inherit', 'pipe'],
    env: { ...process.env, HOST: '0.0.0.0' }
  });
  
  backendProcess = backend;
  
  // 捕获 stderr（包含错误堆栈）
  backend.stderr.on('data', (data) => {
    const text = data.toString();
    stderrData += text;
    process.stderr.write(data);
  });
  
  backend.on('error', (err) => {
    lastBackendError = err.message;
    lastBackendStack = err.stack;
    
    logError(`❌ 后端启动失败: ${err.message}`);
    logError(`   错误代码: ${err.code}`);
    if (err.stack) {
      logError(`   错误堆栈:`);
      err.stack.split('\n').forEach(line => {
        logError(`     ${line}`);
      });
    }
    
    if (!isShuttingDown && backendRestartCount < MAX_BACKEND_RESTARTS) {
      logWarning(`   尝试自动重启后端... (${backendRestartCount + 1}/${MAX_BACKEND_RESTARTS})`);
    } else {
      process.exit(1);
    }
  });
  
  backend.on('close', (code, signal) => {
    if (isShuttingDown) return;
    
    if (code !== 0) {
      logError(`❌ 后端进程异常退出`);
      logError(`   退出码: ${code}`);
      logError(`   信号: ${signal || '无'}`);
      
      // 显示后端 stderr 中的错误信息
      if (stderrData.trim()) {
        logError(`   后端错误输出:`);
        const errorLines = stderrData.trim().split('\n').slice(-20);
        errorLines.forEach(line => {
          logError(`     ${line}`);
        });
        lastBackendStack = stderrData;
      }
      
      if (backendRestartCount < MAX_BACKEND_RESTARTS) {
        backendRestartCount++;
        logWarning('');
        logWarning(`🔄 自动重启后端 (${backendRestartCount}/${MAX_BACKEND_RESTARTS})...`);
        
        // 清空错误缓存
        stderrData = '';
        stdoutData = '';
        
        setTimeout(async () => {
          try {
            await startBackend();
            logSuccess(`✅ 后端重启成功`);
          } catch (restartErr) {
            logError(`❌ 后端重启失败: ${restartErr.message}`);
            if (restartErr.stack) {
              logError(`   堆栈: ${restartErr.stack}`);
            }
          }
        }, 2000);
      } else {
        logError(``);
        logError(`❌ 后端已重启 ${MAX_BACKEND_RESTARTS} 次仍失败，停止重试`);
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
        process.exit(1);
      }
    }
  });
  
  return { backend, startTime: backendStartTime };
}

async function waitForBackend(maxRetries = 10) {
  logStep('HEALTH', '等待后端就绪...');
  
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
                logDebug(`  尝试 ${i + 1}/${maxRetries}: 成功 (${attemptTime}ms)`);
                logDebug(`  响应: ${JSON.stringify(json)}`);
                backendReady = true;
              } catch (parseErr) {
                const record = { attempt: i + 1, error: '响应解析失败', data: data.slice(0, 100), time: attemptTime };
                failedAttempts.push(record);
                logDebug(`  尝试 ${i + 1}/${maxRetries}: 响应解析失败 (${attemptTime}ms)`);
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
  
  if (backendReady) {
    logSuccess('✅ 后端健康检查通过');
    return true;
  } else {
    logWarning('⚠️  后端健康检查失败');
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
        logWarning('    • 连接被拒绝 - 后端可能未启动或端口错误');
        logWarning('    • 检查后端进程是否在运行: ps aux | grep node');
        logWarning('    • 检查端口是否被监听: lsof -i :3000');
      } else if (lastError.code === 'ETIMEDOUT' || lastError.code === 'ESOCKETTIMEDOUT') {
        logWarning('    • 连接超时 - 后端响应过慢或卡死');
        logWarning('    • 检查后端日志是否有错误');
        logWarning('    • 尝试重启后端服务');
      } else if (lastError.code === 'ECONNRESET') {
        logWarning('    • 连接被重置 - 后端可能崩溃');
        logWarning('    • 检查后端日志是否有异常');
      } else {
        logWarning(`    • 错误类型: ${lastError.code || '未知'}`);
        logWarning(`    • 错误信息: ${lastError.message}`);
      }
    }
    
    if (lastStatusCode) {
      if (lastStatusCode === 404) {
        logWarning('    • 404 Not Found - 健康检查路由不存在');
        logWarning('    • 确认后端代码中是否定义了 /api/health');
      } else if (lastStatusCode >= 500) {
        logWarning(`    • ${lastStatusCode} 服务器错误 - 后端内部错误`);
        logWarning('    • 检查后端日志获取详细错误信息');
      } else if (lastStatusCode >= 400) {
        logWarning(`    • ${lastStatusCode} 客户端错误 - 请求格式问题`);
      }
    }
    
    if (lastResponse) {
      logWarning(`    • 最后响应: ${lastResponse.slice(0, 200)}`);
    }
    
    logWarning('');
    logWarning('  继续启动前端，但部分功能可能不可用');
    return false;
  }
}

async function startFrontend() {
  logStep('FRONTEND', '启动前端服务...');
  
  const frontendStartTime = Date.now();
  
  logDebug(`  命令: npx vite --host 0.0.0.0`);
  logDebug(`  端口: 5173`);
  logDebug(`  主机: 0.0.0.0`);
  
  const frontend = spawn('npx', ['vite', '--host', '0.0.0.0'], {
    cwd: process.cwd(),
    shell: true,
    stdio: 'inherit'
  });
  
  frontend.on('error', (err) => {
    logError(`❌ 前端启动失败: ${err.message}`);
    logError(`   错误代码: ${err.code}`);
    process.exit(1);
  });
  
  frontend.on('close', (code, signal) => {
    if (code !== 0) {
      logError(`❌ 前端进程异常退出`);
      logError(`   退出码: ${code}`);
      logError(`   信号: ${signal || '无'}`);
    }
  });
  
  return { frontend, startTime: frontendStartTime };
}

async function main() {
  try {
    log('\n╔════════════════════════════════════════════════════════╗', COLORS.PURPLE);
    log('║        🚀 GrowthDashboard 一键启动 v3.0               ║', COLORS.PURPLE);
    log('╚════════════════════════════════════════════════════════╝\n', COLORS.PURPLE);

    const totalStartTime = Date.now();
    
    checkEnvironment();
    log('');
    
    const portsOk = await checkPorts();
    log('');
    
    if (!portsOk) {
      logError('启动终止: 端口被占用');
      process.exit(1);
    }
    
    checkFiles();
    log('');
    
    checkDatabase();
    log('');
    
    await checkAndBuildBackend();
    log('');
    
    const { backend, startTime: backendStartTime } = await startBackend();
    log('');
    
    const backendReady = await waitForBackend(10);
    log('');
    
    const { frontend, startTime: frontendStartTime } = await startFrontend();
    
    await delay(3000);
    
    const totalMs = Date.now() - totalStartTime;
    const backendMs = Date.now() - backendStartTime - 3000;
    const frontendMs = Date.now() - frontendStartTime;
    
    log('\n╔════════════════════════════════════════════════════════╗', COLORS.GREEN);
    logSuccess('🎉 GrowthDashboard 全部启动成功！');
    log('╠════════════════════════════════════════════════════════╣', COLORS.GREEN);
    logInfo('🌐 前端地址 (本机):   http://localhost:5173');
    logInfo(`🌐 前端地址 (内网):   http://${LOCAL_IP}:5173`);
    logInfo('🔧 后端地址 (本机):   http://localhost:3000');
    logInfo(`🔧 后端地址 (内网):   http://${LOCAL_IP}:3000`);
    logInfo('🛠️  CMS管理:   http://localhost:5173/cms');
    logInfo('💚 健康检查:   http://localhost:3000/api/health');
    log('╠════════════════════════════════════════════════════════╣', COLORS.GREEN);
    log(`⏱️  总耗时: ${totalMs}ms (后端 ${backendMs}ms + 前端 ${frontendMs}ms)`, COLORS.CYAN);
    log('║                                                        ║', COLORS.GREEN);
    log('║  📋 下方实时输出 API 请求日志 (Ctrl+C 停止全部服务)     ║', COLORS.YELLOW);
    log('╚════════════════════════════════════════════════════════╝\n', COLORS.GREEN);
    
    const cleanup = () => {
      isShuttingDown = true;
      log('\n');
      logStep('EXIT', '收到终止信号，正在关闭服务...');
      try {
        if (backendProcess) backendProcess.kill('SIGTERM');
        frontend.kill('SIGTERM');
        logSuccess('✅ 服务已停止');
      } catch (err) {
        logError(`停止服务时出错: ${err.message}`);
      }
      process.exit(0);
    };
    
    process.on('SIGINT', cleanup);
    process.on('SIGTERM', cleanup);
    
  } catch (error) {
    logError(`\n❌ 启动失败: ${error.message}`);
    logError(`   堆栈: ${error.stack}`);
    process.exit(1);
  }
}

main();
