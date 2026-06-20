#!/usr/bin/env bash
# growth-status — 查看 GrowthDashboard 服务状态
PID_DIR="${PID_DIR:-/tmp/growth-dashboard}"
PID_FILE="$PID_DIR/backend.pid"
HEALTH_LOG="$PID_DIR/health.log"
STOP_LOG="$PID_DIR/stop.log"
BACKUP_DIR="$PID_DIR/backups"

echo "╔════════════════════════════════════════════════════╗"
echo "║  GrowthDashboard 服务状态                           ║"
echo "╚════════════════════════════════════════════════════╝"
echo ""

# 后端端口
if lsof -i :3000 >/dev/null 2>&1; then
  echo "✓ 后端 (3000): 运行中"
elif ss -tln 2>/dev/null | grep -q ':3000 '; then
  echo "✓ 后端 (3000): 运行中"
else
  echo "✗ 后端 (3000): 未运行"
fi

# 前端端口
if lsof -i :5173 >/dev/null 2>&1; then
  echo "✓ 前端 (5173): 运行中"
elif ss -tln 2>/dev/null | grep -q ':5173 '; then
  echo "✓ 前端 (5173): 运行中"
else
  echo "✗ 前端 (5173): 未运行"
fi

# PID 文件
if [[ -f "$PID_FILE" ]]; then
  pid=$(cat "$PID_FILE" 2>/dev/null)
  if kill -0 "$pid" 2>/dev/null; then
    echo "✓ 后端 PID: $pid (活跃)"
  else
    echo "⚠ 后端 PID: $pid (僵死)"
  fi
else
  echo "ℹ 后端 PID 文件: 不存在"
fi

# 日志
[[ -f "$HEALTH_LOG" ]] && echo "📊 健康日志: $HEALTH_LOG ($(wc -l < "$HEALTH_LOG" 2>/dev/null) 行)"
[[ -f "$STOP_LOG"   ]] && echo "🛑 停止日志: $STOP_LOG ($(wc -l < "$STOP_LOG" 2>/dev/null) 行)"
[[ -d "$BACKUP_DIR" ]] && echo "📦 备份数: $(ls -1 "$BACKUP_DIR" 2>/dev/null | wc -l) 个"

echo ""
echo "健康检查: curl http://localhost:3000/api/health"
echo "启动服务: start-all"
echo "停止服务: stop-all"
