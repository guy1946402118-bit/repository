const { spawn, exec } = require('child_process');
const fs = require('fs');

const COLORS = {
  RED: '\x1b[31m',
  GREEN: '\x1b[32m',
  YELLOW: '\x1b[33m',
  BLUE: '\x1b[34m',
  PURPLE: '\x1b[35m',
  CYAN: '\x1b[36m',
  RESET: '\x1b[0m'
};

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

function delay(ms) {
  return new Promise(resolve => setTimeout(resolve, ms));
}

async function checkAndBuildBackend() {
  const distPath = './server/dist/index.js';
  
  if (!fs.existsSync(distPath)) {
    logWarning(`⚠️  后端未编译，正在编译...`);
    logInfo(`📦 运行: npm run build (in server/)`);
    
    return new Promise((resolve, reject) => {
      const build = exec('npm run build', { cwd: './server' }, (error, stdout, stderr) => {
        if (error) {
          logError(`❌ 后端编译失败: ${error.message}`);
          reject(error);
          return;
        }
        if (stderr) {
          console.log(COLORS.YELLOW + stderr + COLORS.RESET);
        }
        logSuccess(`✅ 后端编译成功`);
        resolve();
      });
      
      build.stdout.on('data', (data) => {
        process.stdout.write(data);
      });
    });
  } else {
    logSuccess(`✅ 后端已编译`);
  }
}

async function main() {
  try {
    log('\n╔════════════════════════════════════════════════════════╗', COLORS.PURPLE);
    log('║        🚀 GrowthDashboard 一键启动 v2.0               ║', COLORS.PURPLE);
    log('╚════════════════════════════════════════════════════════╝\n', COLORS.PURPLE);

    const startTime = Date.now();
    
    // 检查并编译后端
    await checkAndBuildBackend();
    
    // 启动后端
    logInfo('🔧 启动后端服务 (Express + Prisma)...');
    const backendStartTime = Date.now();
    const backend = spawn('node', ['server/dist/index.js'], {
      cwd: process.cwd(),
      shell: true,
      stdio: 'inherit'
    });
    
    backend.on('error', (err) => {
      logError(`❌ 后端启动失败: ${err.message}`);
      process.exit(1);
    });
    
    backend.on('close', (code) => {
      if (code !== 0) {
        logError(`❌ 后端进程异常退出，代码: ${code}`);
      }
    });

    // 等待后端启动并检测健康状态
    logInfo('⏳ 等待后端就绪...');
    await delay(2000);
    
    let backendReady = false;
    for (let i = 0; i < 5; i++) {
      try {
        const http = require('http');
        const req = http.get('http://localhost:3000/api/health', (res) => {
          let data = '';
          res.on('data', chunk => data += chunk);
          res.on('end', () => {
            try { JSON.parse(data); backendReady = true; } catch {}
          });
        });
        req.on('error', () => {});
        req.setTimeout(1000, () => req.destroy());
        await delay(1200);
        if (backendReady) break;
      } catch { /* ignore */ }
      await delay(500);
    }
    
    if (backendReady) {
      const bootMs = Date.now() - backendStartTime;
      logSuccess(`✅ 后端就绪 (${bootMs}ms) — 请求日志将在下方实时输出`);
    } else {
      logWarning('⚠️  后端可能未完全就绪，继续启动前端...');
    }
    
    // 启动前端
    logInfo('\n🌐 启动前端服务 (Vite + React)...');
    const frontendStartTime = Date.now();
    const frontend = spawn('npm', ['run', 'dev'], {
      cwd: process.cwd(),
      shell: true,
      stdio: 'inherit'
    });
    
    frontend.on('error', (err) => {
      logError(`❌ 前端启动失败: ${err.message}`);
      process.exit(1);
    });
    
    frontend.on('close', (code) => {
      if (code !== 0) {
        logError(`❌ 前端进程异常退出，代码: ${code}`);
      }
    });

    // 等待前端编译
    await delay(3000);
    const frontMs = Date.now() - frontendStartTime;

    // 输出访问信息
    const totalMs = Date.now() - startTime;
    log('\n╔════════════════════════════════════════════════════════╗', COLORS.GREEN);
    logSuccess('🎉 GrowthDashboard 全部启动成功！');
    log('╠════════════════════════════════════════════════════════╣', COLORS.GREEN);
    logInfo('🌐 前端地址:   http://localhost:5173');
    logInfo('🔧 后端地址:   http://localhost:3000');
    logInfo('🛠️  CMS管理:   http://localhost:5173/cms');
    logInfo('💚 健康检查:   http://localhost:3000/api/health');
    log('╠════════════════════════════════════════════════════════╣', COLORS.GREEN);
    log(`⏱️  总耗时:     ${totalMs}ms (后端${Date.now()-backendStartTime-frontMs}ms + 前端~${frontMs}ms)`, COLORS.CYAN);
    log('║                                                        ║', COLORS.GREEN);
    log('║  📋 下方实时输出 API 请求日志 (Ctrl+C 停止全部服务)     ║', COLORS.YELLOW);
    log('╚════════════════════════════════════════════════════════╝\n', COLORS.GREEN);
    
  } catch (error) {
    logError(`❌ 启动失败: ${error.message}`);
    process.exit(1);
  }
}

main();