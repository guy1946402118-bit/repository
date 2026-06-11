#!/bin/bash

# ============================================
# GrowthDashboard 一键启动脚本 v3.0
# 带详细日志和错误处理
# ============================================

set -e

# 颜色定义
RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[0;33m'
BLUE='\033[0;34m'
PURPLE='\033[0;35m'
CYAN='\033[0;36m'
WHITE='\033[0;37m'
DIM='\033[0;2m'
RESET='\033[0m'

# 获取内网 IP
get_local_ip() {
    local ip=""
    if command -v ip &> /dev/null; then
        ip=$(ip route get 1 2>/dev/null | awk '{for(i=1;i<=NF;i++) if($i=="src") print $(i+1)}' | head -1)
    elif command -v ifconfig &> /dev/null; then
        ip=$(ifconfig | grep "inet " | grep -v 127.0.0.1 | awk '{print $2}' | head -1)
    fi
    echo "${ip:-127.0.0.1}"
}

LOCAL_IP=$(get_local_ip)

# 日志函数
log() { echo -e "${1}${2}${RESET}"; }
log_error() { log "$RED" "❌ $1"; }
log_success() { log "$GREEN" "✅ $1"; }
log_info() { log "$CYAN" "$1"; }
log_warning() { log "$YELLOW" "⚠️  $1"; }
log_debug() { log "$DIM" "  $1"; }

log_step() {
    local step="$1"
    local msg="$2"
    local ts=$(date '+%Y-%m-%d %H:%M:%S')
    echo -e "${DIM}${ts}${RESET} ${BLUE}[${step}]${RESET} ${msg}"
}

# 获取耗时
get_elapsed() {
    local start=$1
    local end=$(date +%s%3N)
    echo $(( end - start ))
}

# 清理函数
cleanup() {
    echo ""
    log_step "EXIT" "收到终止信号，正在关闭服务..."
    
    # 设置关闭标志，防止自动重启
    touch /tmp/growthdashboard_shutdown
    
    if [ ! -z "$MONITOR_PID" ]; then
        kill $MONITOR_PID 2>/dev/null || true
        log_debug "监控进程已停止 (PID: $MONITOR_PID)"
    fi
    
    if [ ! -z "$BACKEND_PID" ]; then
        kill $BACKEND_PID 2>/dev/null || true
        log_debug "后端进程已停止 (PID: $BACKEND_PID)"
    fi
    
    if [ ! -z "$FRONTEND_PID" ]; then
        kill $FRONTEND_PID 2>/dev/null || true
        log_debug "前端进程已停止 (PID: $FRONTEND_PID)"
    fi
    
    # 清理临时文件
    rm -f /tmp/growthdashboard_shutdown
    rm -f /tmp/growthdashboard_backend_error.log
    
    log_success "服务已停止"
    exit 0
}

trap cleanup SIGINT SIGTERM

# 检查端口是否被占用
check_port() {
    local port=$1
    local service=$2
    
    if lsof -i :$port > /dev/null 2>&1; then
        local pid=$(lsof -t -i :$port 2>/dev/null | head -1)
        local process=$(ps -p $pid -o comm= 2>/dev/null || echo "未知进程")
        log_error "端口 ${port} 已被占用"
        log_debug "占用进程: PID=${pid}, 名称=${process}"
        log_debug "提示: 使用 'kill ${pid}' 终止该进程，或使用 'lsof -i :${port}' 查看详情"
        return 1
    elif netstat -an 2>/dev/null | grep -q ":${port}.*LISTEN"; then
        log_error "端口 ${port} 已被占用 (netstat 检测)"
        log_debug "提示: 使用 'netstat -tlnp | grep :${port}' 查看详情"
        return 1
    elif ss -tln 2>/dev/null | grep -q ":${port}"; then
        log_error "端口 ${port} 已被占用 (ss 检测)"
        log_debug "提示: 使用 'ss -tlnp | grep :${port}' 查看详情"
        return 1
    fi
    return 0
}

# 等待端口释放
wait_for_port() {
    local port=$1
    local max_wait=10
    local count=0
    
    while [ $count -lt $max_wait ]; do
        if ! lsof -i :$port > /dev/null 2>&1 && ! netstat -an 2>/dev/null | grep -q ":${port}.*LISTEN"; then
            return 0
        fi
        sleep 1
        count=$((count + 1))
    done
    return 1
}

# ============================================
# 主流程
# ============================================

main() {
    local total_start=$(date +%s%3N)
    
    echo ""
    log "$PURPLE" "╔════════════════════════════════════════════════════════╗"
    log "$PURPLE" "║        🚀 GrowthDashboard 一键启动 v3.0               ║"
    log "$PURPLE" "╚════════════════════════════════════════════════════════╝"
    echo ""
    
    # ----------------------------------------
    # 1. 环境检查
    # ----------------------------------------
    log_step "ENV" "检查运行环境..."
    
    local node_version=$(node --version 2>/dev/null || echo "未安装")
    local npm_version=$(npm --version 2>/dev/null || echo "未安装")
    local platform=$(uname -s)
    local arch=$(uname -m)
    local cwd=$(pwd)
    
    log_debug "Node.js: ${node_version}"
    log_debug "npm: ${npm_version}"
    log_debug "Platform: ${platform} (${arch})"
    log_debug "CWD: ${cwd}"
    log_debug "Local IP: ${LOCAL_IP}"
    
    if [ "$node_version" = "未安装" ]; then
        log_error "Node.js 未安装，请先安装 Node.js >= 18"
        exit 1
    fi
    
    local node_major=$(echo $node_version | sed 's/v//' | cut -d. -f1)
    if [ "$node_major" -lt 18 ]; then
        log_warning "Node.js 版本过低 (需要 >= 18)，当前: ${node_version}"
    fi
    
    log_success "环境检查通过 (Node ${node_version}, npm ${npm_version})"
    echo ""
    
    # ----------------------------------------
    # 2. 端口检查
    # ----------------------------------------
    log_step "PORTS" "检查端口占用..."
    
    local ports_ok=true
    local backend_port=3000
    local frontend_port=5173
    
    log_debug "后端端口: ${backend_port}"
    log_debug "前端端口: ${frontend_port}"
    
    if ! check_port $backend_port "后端"; then
        ports_ok=false
    else
        log_debug "端口 ${backend_port} 可用"
    fi
    
    if ! check_port $frontend_port "前端"; then
        ports_ok=false
    else
        log_debug "端口 ${frontend_port} 可用"
    fi
    
    if [ "$ports_ok" = true ]; then
        log_success "端口检查通过"
    else
        log_error "端口检查失败，请先释放被占用的端口"
        log_info "提示: 使用 'kill \$(lsof -t -i :3000)' 终止占用 3000 端口的进程"
        log_info "提示: 使用 'kill \$(lsof -t -i :5173)' 终止占用 5173 端口的进程"
        exit 1
    fi
    echo ""
    
    # ----------------------------------------
    # 3. 文件检查
    # ----------------------------------------
    log_step "FILES" "检查项目文件..."
    
    local files_ok=true
    
    check_file() {
        local file="$1"
        local desc="$2"
        if [ -f "$file" ]; then
            local size=$(stat -f%z "$file" 2>/dev/null || stat -c%s "$file" 2>/dev/null || echo "?")
            log_debug "✓ ${file} (${size} bytes)"
        else
            log_warning "✗ ${file} (${desc}) - 不存在"
            files_ok=false
        fi
    }
    
    check_file "./package.json" "前端配置"
    check_file "./server/package.json" "后端配置"
    check_file "./server/prisma/schema.prisma" "数据库模型"
    check_file "./server/.env" "后端环境变量"
    check_file "./vite.config.ts" "Vite 配置"
    
    if [ -f "./server/.env" ]; then
        local has_jwt=$(grep -c "JWT_SECRET" ./server/.env 2>/dev/null || echo "0")
        local has_db=$(grep -c "DATABASE_URL" ./server/.env 2>/dev/null || echo "0")
        log_debug ".env 配置: JWT_SECRET=$([ "$has_jwt" -gt 0 ] && echo '✓' || echo '✗'), DATABASE_URL=$([ "$has_db" -gt 0 ] && echo '✓' || echo '✗')"
    fi
    
    if [ "$files_ok" = true ]; then
        log_success "项目文件检查通过"
    else
        log_warning "部分文件缺失，可能影响启动"
    fi
    echo ""
    
    # ----------------------------------------
    # 4. 数据库检查
    # ----------------------------------------
    log_step "DB" "检查数据库..."
    
    if [ -f "./server/data/dev.db" ]; then
        local db_size=$(stat -f%z "./server/data/dev.db" 2>/dev/null || stat -c%s "./server/data/dev.db" 2>/dev/null || echo "?")
        local db_kb=$(echo "scale=2; $db_size / 1024" | bc 2>/dev/null || echo "${db_size}")
        log_debug "数据库文件: ./server/data/dev.db (${db_kb} KB)"
        log_success "数据库文件存在"
    else
        log_warning "数据库文件不存在，将自动创建"
    fi
    echo ""
    
    # ----------------------------------------
    # 5. 后端编译检查
    # ----------------------------------------
    log_step "BUILD" "检查后端编译状态..."
    
    if [ -f "./server/tsconfig.json" ]; then
        log_debug "TypeScript 配置: ./server/tsconfig.json"
    fi
    
    if [ ! -f "./server/dist/index.js" ]; then
        log_warning "后端未编译，正在编译..."
        log_info "📦 运行: npm run build (in server/)"
        log_debug "工作目录: ${cwd}/server"
        
        local build_start=$(date +%s%3N)
        
        cd server
        if npm run build 2>&1 | while read -r line; do
            if echo "$line" | grep -qi "error"; then
                log_error "[tsc] ${line}"
            else
                log_debug "[tsc] ${line}"
            fi
        done; then
            local build_time=$(get_elapsed $build_start)
            cd ..
            
            if [ -f "./server/dist/index.js" ]; then
                local dist_size=$(stat -f%z "./server/dist/index.js" 2>/dev/null || stat -c%s "./server/dist/index.js" 2>/dev/null || echo "?")
                log_debug "输出文件: ./server/dist/index.js (${dist_size} bytes)"
                log_success "后端编译成功 (${build_time}ms)"
            else
                log_error "后端编译失败 - 输出文件不存在"
                exit 1
            fi
        else
            cd ..
            local build_time=$(get_elapsed $build_start)
            log_error "后端编译失败 (${build_time}ms)"
            exit 1
        fi
    else
        local dist_size=$(stat -f%z "./server/dist/index.js" 2>/dev/null || stat -c%s "./server/dist/index.js" 2>/dev/null || echo "?")
        local dist_mtime=$(stat -f "%Sm" "./server/dist/index.js" 2>/dev/null || stat -c "%y" "./server/dist/index.js" 2>/dev/null || echo "?")
        log_debug "已编译: ./server/dist/index.js"
        log_debug "大小: ${dist_size} bytes, 修改时间: ${dist_mtime}"
        log_success "后端已编译"
    fi
    echo ""
    
    # ----------------------------------------
    # 6. 启动后端
    # ----------------------------------------
    log_step "BACKEND" "启动后端服务..."
    
    local backend_start=$(date +%s%3N)
    local MAX_RESTARTS=3
    local restart_count=0
    local ERROR_LOG="/tmp/growthdashboard_backend_error.log"
    
    log_debug "命令: node server/dist/index.js"
    log_debug "端口: 3000"
    log_debug "主机: 0.0.0.0"
    log_debug "最大重启次数: ${MAX_RESTARTS}"
    log_debug "错误日志: ${ERROR_LOG}"
    
    # 清空错误日志
    > "$ERROR_LOG"
    
    start_backend() {
        HOST=0.0.0.0 node server/dist/index.js 2>> "$ERROR_LOG" &
        BACKEND_PID=$!
        log_debug "后端进程 PID: ${BACKEND_PID}"
    }
    
    show_last_error() {
        if [ -f "$ERROR_LOG" ] && [ -s "$ERROR_LOG" ]; then
            log_error ""
            log_error "   ========== 后端错误输出 =========="
            tail -30 "$ERROR_LOG" | while IFS= read -r line; do
                log_error "     $line"
            done
            log_error "   ==================================="
        fi
    }
    
    start_backend
    
    # 等待后端启动
    sleep 2
    
    # 检查进程是否存活
    if ! kill -0 $BACKEND_PID 2>/dev/null; then
        log_error "后端启动失败 - 进程已退出"
        show_last_error
        log_error ""
        log_error "   排查建议:"
        log_error "   1. 检查 server/dist/index.js 是否存在"
        log_error "   2. 运行 'cd server && npm run build' 重新编译"
        log_error "   3. 检查数据库文件 server/data/dev.db"
        log_error "   4. 检查 server/.env 配置是否正确"
        log_error "   5. 手动运行 'node server/dist/index.js' 查看完整错误"
        rm -f "$ERROR_LOG"
        exit 1
    fi
    
    # 后端监控进程（自动重启）
    (
        while true; do
            if ! kill -0 $BACKEND_PID 2>/dev/null; then
                if [ -f /tmp/growthdashboard_shutdown ]; then
                    exit 0
                fi
                
                if [ $restart_count -lt $MAX_RESTARTS ]; then
                    restart_count=$((restart_count + 1))
                    echo ""
                    log_warning "🔄 后端进程已退出，自动重启 (${restart_count}/${MAX_RESTARTS})..."
                    
                    # 显示上次错误
                    if [ -f "$ERROR_LOG" ] && [ -s "$ERROR_LOG" ]; then
                        log_warning "   上次错误:"
                        tail -10 "$ERROR_LOG" | while IFS= read -r line; do
                            log_debug "     $line"
                        done
                    fi
                    
                    # 清空错误日志
                    > "$ERROR_LOG"
                    
                    start_backend
                    sleep 2
                    
                    if kill -0 $BACKEND_PID 2>/dev/null; then
                        log_success "✅ 后端重启成功 (PID: ${BACKEND_PID})"
                    else
                        log_error "❌ 后端重启失败"
                        show_last_error
                    fi
                else
                    log_error ""
                    log_error "❌ 后端已重启 ${MAX_RESTARTS} 次仍失败，停止重试"
                    show_last_error
                    log_error ""
                    log_error "   排查建议:"
                    log_error "   1. 检查 server/dist/index.js 是否存在"
                    log_error "   2. 运行 'cd server && npm run build' 重新编译"
                    log_error "   3. 检查数据库文件 server/data/dev.db"
                    log_error "   4. 检查 server/.env 配置是否正确"
                    log_error "   5. 手动运行 'node server/dist/index.js' 查看完整错误"
                    log_error "   6. 查看错误日志: cat $ERROR_LOG"
                    rm -f "$ERROR_LOG"
                    exit 1
                fi
            fi
            sleep 3
        done
    ) &
    MONITOR_PID=$!
    
    log_debug "监控进程 PID: ${MONITOR_PID}"
    
    echo ""
    
    # ----------------------------------------
    # 7. 健康检查
    # ----------------------------------------
    log_step "HEALTH" "等待后端就绪..."
    
    local max_retries=10
    local backend_ready=false
    local last_error=""
    local last_status_code=""
    local last_response=""
    local failed_attempts=""
    
    for i in $(seq 1 $max_retries); do
        local attempt_start=$(date +%s%3N)
        local response_file=$(mktemp)
        local http_code=$(curl -s -o "$response_file" -w "%{http_code}" --connect-timeout 2 --max-time 3 "http://localhost:3000/api/health" 2>/dev/null)
        local curl_exit=$?
        local attempt_time=$(get_elapsed $attempt_start)
        
        if [ "$curl_exit" -eq 0 ] && [ "$http_code" = "200" ]; then
            log_debug "尝试 ${i}/${max_retries}: 成功 (${attempt_time}ms)"
            backend_ready=true
            rm -f "$response_file"
            break
        else
            local error_desc=""
            
            if [ "$curl_exit" -ne 0 ]; then
                case $curl_exit in
                    7)  error_desc="连接被拒绝 (ECONNREFUSED)" ;;
                    28) error_desc="连接超时" ;;
                    6)  error_desc="无法解析主机" ;;
                    5)  error_desc="无法连接代理" ;;
                    *)  error_desc="curl错误码 $curl_exit" ;;
                esac
                last_error="$error_desc"
            elif [ "$http_code" != "200" ]; then
                error_desc="状态码 $http_code"
                last_status_code="$http_code"
                last_response=$(cat "$response_file" 2>/dev/null | head -c 200)
            fi
            
            failed_attempts="${failed_attempts}#${i}: ${error_desc} (${attempt_time}ms)\n"
            log_debug "尝试 ${i}/${max_retries}: ${error_desc} (${attempt_time}ms)"
            
            rm -f "$response_file"
            sleep 0.8
        fi
    done
    
    if [ "$backend_ready" = true ]; then
        log_success "后端健康检查通过"
    else
        log_warning "⚠️  后端健康检查失败"
        log_warning ""
        log_warning "  失败详情:"
        echo -e "$failed_attempts" | tail -5 | while read -r line; do
            [ -n "$line" ] && log_warning "    $line"
        done
        
        log_warning ""
        log_warning "  诊断建议:"
        
        if echo "$last_error" | grep -q "连接被拒绝"; then
            log_warning "    • 连接被拒绝 - 后端可能未启动或端口错误"
            log_warning "    • 检查后端进程: ps aux | grep node"
            log_warning "    • 检查端口监听: lsof -i :3000"
        elif echo "$last_error" | grep -q "超时"; then
            log_warning "    • 连接超时 - 后端响应过慢或卡死"
            log_warning "    • 检查后端日志是否有错误"
            log_warning "    • 尝试重启后端服务"
        fi
        
        if [ -n "$last_status_code" ]; then
            if [ "$last_status_code" = "404" ]; then
                log_warning "    • 404 Not Found - 健康检查路由不存在"
                log_warning "    • 确认后端代码中是否定义了 /api/health"
            elif [ "$last_status_code" -ge 500 ]; then
                log_warning "    • ${last_status_code} 服务器错误 - 后端内部错误"
                log_warning "    • 检查后端日志获取详细错误信息"
            fi
        fi
        
        if [ -n "$last_response" ]; then
            log_warning "    • 最后响应: ${last_response}"
        fi
        
        log_warning ""
        log_warning "  继续启动前端，但部分功能可能不可用"
    fi
    echo ""
    
    # ----------------------------------------
    # 8. 启动前端
    # ----------------------------------------
    log_step "FRONTEND" "启动前端服务..."
    
    local frontend_start=$(date +%s%3N)
    
    log_debug "命令: npx vite --host 0.0.0.0"
    log_debug "端口: 5173"
    log_debug "主机: 0.0.0.0"
    
    npx vite --host 0.0.0.0 &
    FRONTEND_PID=$!
    
    log_debug "前端进程 PID: ${FRONTEND_PID}"
    
    sleep 3
    
    # 检查进程是否存活
    if ! kill -0 $FRONTEND_PID 2>/dev/null; then
        log_error "前端启动失败 - 进程已退出"
        exit 1
    fi
    
    # ----------------------------------------
    # 9. 输出结果
    # ----------------------------------------
    local total_time=$(get_elapsed $total_start)
    local backend_time=$(get_elapsed $backend_start)
    local frontend_time=$(get_elapsed $frontend_start)
    
    echo ""
    log "$GREEN" "╔════════════════════════════════════════════════════════╗"
    log_success "🎉 GrowthDashboard 全部启动成功！"
    log "$GREEN" "╠════════════════════════════════════════════════════════╣"
    log_info "🌐 前端地址 (本机):   http://localhost:5173"
    log_info "🌐 前端地址 (内网):   http://${LOCAL_IP}:5173"
    log_info "🔧 后端地址 (本机):   http://localhost:3000"
    log_info "🔧 后端地址 (内网):   http://${LOCAL_IP}:3000"
    log_info "🛠️  CMS管理:   http://localhost:5173/cms"
    log_info "💚 健康检查:   http://localhost:3000/api/health"
    log "$GREEN" "╠════════════════════════════════════════════════════════╣"
    log "$CYAN" "⏱️  总耗时: ${total_time}ms (后端 ${backend_time}ms + 前端 ${frontend_time}ms)"
    log "$GREEN" "║                                                        ║"
    log "$YELLOW" "║  📋 下方实时输出 API 请求日志 (Ctrl+C 停止全部服务)     ║"
    log "$GREEN" "╚════════════════════════════════════════════════════════╝"
    echo ""
    
    # 等待子进程
    wait
}

# 运行主函数
main "$@"
