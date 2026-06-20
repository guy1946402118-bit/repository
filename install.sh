#!/usr/bin/env bash
# ============================================================================
# install.sh — GrowthDashboard 全局命令安装脚本
#
# 功能:
#   1. 在 ~/.local/bin/ 创建 start-all / stop-all / growth-status
#   2. 验证 PATH 中包含 ~/.local/bin
#   3. 自动安装到用户的 .zshrc / .bashrc (如未配置)
#   4. 验证安装结果
#   5. 可重复运行 (幂等)
#
# 用法:
#   ./install.sh           # 安装
#   ./install.sh --check   # 仅检查，不修改
#   ./install.sh --uninstall  # 卸载
#
# 跨设备支持:
#   任何 Linux/macOS + zsh/bash 系统，运行此脚本即生效
# ============================================================================

set -e

# ===== 颜色 =====
RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[0;33m'
BLUE='\033[0;34m'
CYAN='\033[0;36m'
DIM='\033[2m'
BOLD='\033[1m'
RESET='\033[0m'

info()  { echo -e "${CYAN}ℹ${RESET}  $*"; }
ok()    { echo -e "${GREEN}✓${RESET}  $*"; }
warn()  { echo -e "${YELLOW}⚠${RESET}  $*"; }
err()   { echo -e "${RED}✗${RESET}  $*"; }
step()  { echo -e "\n${BLUE}▶${RESET}  ${BOLD}$*${RESET}"; }

# ===== 路径解析 =====
SCRIPT_DIR="$( cd "$( dirname "${BASH_SOURCE[0]:-$0}" )" && pwd )"
PROJECT_DIR="$SCRIPT_DIR"
INSTALL_BIN="$HOME/.local/bin"
SHELL_RC_FILES=("$HOME/.zshrc" "$HOME/.bashrc" "$HOME/.bash_profile" "$HOME/.profile")

# ===== 命令 =====
ACTION="install"
for arg in "$@"; do
  case "$arg" in
    --check)     ACTION="check" ;;
    --uninstall) ACTION="uninstall" ;;
    -h|--help)
      echo "用法: $0 [选项]"
      echo ""
      echo "选项:"
      echo "  (无参数)       安装全局命令 (默认)"
      echo "  --check        仅检查安装状态"
      echo "  --uninstall    卸载全局命令"
      echo "  -h, --help     显示帮助"
      exit 0
      ;;
  esac
done

# ===== 工具函数 =====
command_exists() { command -v "$1" >/dev/null 2>&1; }

# 检查跨设备运行的必备依赖
check_prerequisites() {
  step "[分支: 依赖检测] 跨设备运行前置依赖检查"
  echo ""
  local has_error=false
  local warnings=0

  # ---- Node.js ----
  echo -e "  ${DIM}├─${RESET} ${CYAN}Node.js${RESET} (后端 + start-all 解释器)"
  if command_exists node; then
    local node_ver=$(node --version 2>&1)
    local node_major=$(echo "$node_ver" | sed -E 's/^v([0-9]+).*/\1/')
    if [[ "$node_major" -ge 18 ]]; then
      ok "Node.js $node_ver (主版本 $node_major ≥ 18) ✓"
    else
      err "Node.js $node_ver 存在但版本过低 (需要 ≥ 18)"
      err "  升级方法:"
      err "    - macOS:   brew install node@18"
      err "    - Linux:   curl -fsSL https://deb.nodesource.com/setup_18.x | sudo -E bash - && sudo apt install -y nodejs"
      err "    - 通用:    nvm install 18 && nvm use 18"
      has_error=true
    fi
  else
    err "Node.js 未安装"
    err "  这是必需依赖 (start-all.cjs 是 Node 脚本)"
    err "  安装方法:"
    err "    - macOS:   brew install node@18"
    err "    - Linux:   sudo apt install -y nodejs npm"
    err "    - 通用:    访问 https://nodejs.org/ 下载 LTS 版本"
    err "    - nvm:     curl -o- https://raw.githubusercontent.com/nvm-sh/nvm/v0.39.0/install.sh | bash"
    has_error=true
  fi

  # ---- npm ----
  echo -e "  ${DIM}├─${RESET} ${CYAN}npm${RESET} (前端依赖管理)"
  if command_exists npm; then
    ok "npm $(npm --version 2>&1) ✓"
  else
    err "npm 未安装 (通常随 Node.js 一起安装)"
    err "  解决方案: 重新安装 Node.js (npm 内置)"
    has_error=true
  fi

  # ---- npx ----
  echo -e "  ${DIM}├─${RESET} ${CYAN}npx${RESET} (前端启动器)"
  if command_exists npx; then
    ok "npx $(npx --version 2>&1) ✓"
  else
    warn "npx 未找到 (可能影响前端启动)"
    warnings=$((warnings + 1))
  fi

  # ---- bash 自身 ----
  echo -e "  ${DIM}├─${RESET} ${CYAN}bash${RESET} (本脚本解释器)"
  if command_exists bash; then
    local bash_ver=$(bash -c 'echo "$BASH_VERSION"' 2>/dev/null)
    if [[ -n "$bash_ver" ]]; then
      ok "bash $bash_ver ✓"
    else
      ok "bash (已安装，版本未知) ✓"
    fi
  else
    err "bash 未找到 (本脚本依赖 bash)"
    has_error=true
  fi

  # ---- HOME 目录可写 ----
  # 注意: HOME 本身不一定需要可写 (它可能是 /home 之类的系统目录)
  # 真正需要可写的是 ~/.local/bin 的父目录 (即 HOME 本身或其上级)
  echo -e "  ${DIM}├─${RESET} ${CYAN}HOME 目录${RESET}: $HOME"
  if [[ -w "$HOME" ]]; then
    ok "HOME 目录可写 ✓"
  elif [[ -w "$(dirname "$HOME")" ]] && [[ ! -e "$HOME/.local" ]]; then
    # HOME 不可写但其父目录可写，且 ~/.local 还不存在 → 可以先创建 ~/.local 再创建 ~/.local/bin
    warn "HOME 目录不可写，但其父目录可写且 ~/.local 不存在，仍可继续"
    info "  将通过 'mkdir -p ~/.local/bin' 一次性创建"
  else
    err "HOME 目录不可写: $HOME"
    err "  这将导致无法创建 ~/.local/bin"
    has_error=true
  fi

  # ---- INSTALL_BIN 路径 ----
  echo -e "  ${DIM}├─${RESET} ${CYAN}安装目录${RESET}: $INSTALL_BIN"
  if [[ -d "$INSTALL_BIN" ]]; then
    if [[ -w "$INSTALL_BIN" ]]; then
      local file_count=$(ls -1 "$INSTALL_BIN" 2>/dev/null | wc -l)
      ok "已存在 (含 $file_count 个文件) 且可写 ✓"
    else
      err "目录存在但不可写: $INSTALL_BIN"
      err "  解决方案: chmod u+w $INSTALL_BIN"
      has_error=true
    fi
  elif [[ -e "$INSTALL_BIN" ]]; then
    err "路径已存在但不是目录: $INSTALL_BIN"
    has_error=true
  else
    info "不存在，将在步骤 2 自动创建"
  fi

  # ---- shell 类型 ----
  echo -e "  ${DIM}├─${RESET} ${CYAN}当前 Shell${RESET}: $SHELL"
  case "$SHELL" in
    */zsh)  ok "zsh (将配置 ~/.zshrc) ✓" ;;
    */bash) ok "bash (将配置 ~/.bashrc) ✓" ;;
    */fish)
      warn "fish shell 检测到 (本脚本不自动配置 fish)"
      warnings=$((warnings + 1))
      info "  fish 用户请手动执行:"
      info "    set -U fish_user_paths \$HOME/.local/bin \$fish_user_paths"
      ;;
    */ash|*/dash)
      warn "POSIX shell (仅支持基础配置)"
      warnings=$((warnings + 1))
      info "  请确认 ~/.profile 已 source"
      ;;
    *) warn "未知 shell: $SHELL" ; warnings=$((warnings + 1)) ;;
  esac

  # ---- 项目目录 ----
  echo -e "  ${DIM}├─${RESET} ${CYAN}项目目录${RESET}: $PROJECT_DIR"
  if [[ -d "$PROJECT_DIR" ]]; then
    ok "项目目录存在 ✓"
    for f in start-all.cjs stop-all.cjs; do
      if [[ -f "$PROJECT_DIR/$f" ]]; then
        ok "  ├─ $f 存在 ✓"
      else
        err "  ├─ $f 不存在"
        has_error=true
      fi
    done
  else
    err "项目目录不存在: $PROJECT_DIR"
    has_error=true
  fi

  # ---- 当前 PATH 检查 ----
  echo -e "  ${DIM}├─${RESET} ${CYAN}当前 PATH${RESET}"
  if echo "$PATH" | tr ':' '\n' | grep -qx "$INSTALL_BIN"; then
    ok "$INSTALL_BIN 已在当前 PATH ✓"
  else
    warn "$INSTALL_BIN 不在当前 PATH 中"
    info "  当前 PATH 前 5 项: $(echo "$PATH" | tr ':' '\n' | head -5 | tr '\n' ':')"
    info "  安装后将自动追加到 rc 文件，新终端生效"
  fi

  echo ""

  if $has_error; then
    err "❌ 存在致命错误，无法继续安装"
    err "   请先解决上述问题后重新运行"
    exit 1
  fi

  if [[ $warnings -gt 0 ]]; then
    warn "⚠️  有 $warnings 个警告，安装可继续但可能影响功能"
  else
    ok "✅ 所有依赖检查通过"
  fi
  echo ""
}

# 创建 wrapper 脚本前先检查 Node 路径
detect_node_path() {
  if command_exists node; then
    local node_path=$(command -v node)
    echo "$node_path"
  else
    echo ""
  fi
}

detect_shell_rc() {
  for rc in "${SHELL_RC_FILES[@]}"; do
    [[ -f "$rc" ]] && echo "$rc" && return 0
  done
  return 1
}

ensure_local_bin_in_path() {
  local rc_file="$1"
  local marker="# GrowthDashboard local bin (auto-added)"

  if grep -qF "$marker" "$rc_file" 2>/dev/null; then
    info "PATH 配置已存在: $rc_file"
    return 0
  fi

  cat >> "$rc_file" <<EOF

$marker
case ":\$PATH:" in
  *":\$HOME/.local/bin:"*) ;;
  *) export PATH="\$HOME/.local/bin:\$PATH" ;;
esac
EOF
  ok "已在 $rc_file 添加 PATH 配置"
}

verify_project_files() {
  local missing=0
  for f in start-all.cjs stop-all.cjs; do
    if [[ ! -f "$PROJECT_DIR/$f" ]]; then
      err "项目文件缺失: $PROJECT_DIR/$f"
      missing=$((missing + 1))
    fi
  done
  return $missing
}

# 创建 wrapper 脚本（带 shebang + node 解释器）
# 嵌入 node 绝对路径，避免 PATH 失效时 wrapper 找不到 node
install_wrapper() {
  local cmd_name="$1"
  local target_cjs="$2"
  local install_path="$INSTALL_BIN/$cmd_name"
  local node_path="${NODE_PATH:-$(command -v node 2>/dev/null || echo 'node')}"

  # 备份已存在的非 wrapper 文件
  if [[ -e "$install_path" ]] && [[ ! -f "$install_path" ]]; then
    warn "[分支: 已存在检查] $cmd_name 已是目录/特殊文件: $install_path"
    return 1
  fi

  # 检查是否已经指向正确的 cjs 文件
  if [[ -f "$install_path" ]]; then
    if grep -q "exec \"$node_path\" \"$target_cjs\"" "$install_path" 2>/dev/null; then
      ok "[分支: 已存在检查] $cmd_name wrapper 已存在且正确 → $target_cjs"
      return 0
    elif grep -q "exec node \"$target_cjs\"" "$install_path" 2>/dev/null; then
      info "[分支: 已存在检查] $cmd_name 存在但未嵌入 node 路径，将升级"
    else
      info "[分支: 已存在检查] $cmd_name 已存在但目标不同，覆盖"
    fi
  fi

  cat > "$install_path" <<EOF
#!/usr/bin/env bash
# Auto-generated by GrowthDashboard install.sh
# Wrapper 嵌入 node 绝对路径，避免 PATH 失效
exec "$node_path" "$target_cjs" "\$@"
EOF
  chmod +x "$install_path"
  ok "[分支: 创建] $cmd_name wrapper → $node_path $target_cjs"
}

install_symlink() {
  local cmd_name="$1"
  local target="$2"
  local install_path="$INSTALL_BIN/$cmd_name"

  # 已存在且是普通文件 → 跳过 (避免误覆盖)
  if [[ -f "$install_path" ]] && [[ ! -L "$install_path" ]]; then
    warn "$cmd_name 已是普通文件，跳过: $install_path"
    return 0
  fi

  # 已是正确符号链接
  if [[ -L "$install_path" ]] && [[ "$(readlink -f "$install_path")" == "$(readlink -f "$target")" ]]; then
    chmod +x "$install_path" 2>/dev/null || true
    ok "$cmd_name 已正确链接: $install_path → $target"
    return 0
  fi

  ln -sf "$target" "$install_path"
  chmod +x "$install_path" 2>/dev/null || true
  ok "创建链接: $cmd_name → $target"
}

remove_cmd() {
  local install_path="$1"
  local name="$(basename "$install_path")"

  if [[ ! -e "$install_path" ]] && [[ ! -L "$install_path" ]]; then
    info "$name 不存在，跳过"
    return 0
  fi

  # 不删除普通文件，避免误删用户数据
  if [[ -f "$install_path" ]] && [[ ! -L "$install_path" ]]; then
    warn "$name 是普通文件，跳过 (请手动删除)"
    return 0
  fi

  rm -f "$install_path"
  ok "删除: $name"
}

# 写入 growth-status.sh（独立脚本）
write_growth_status_script() {
  cat > "$PROJECT_DIR/growth-status.sh" <<'STATUS_EOF'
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
STATUS_EOF
  chmod +x "$PROJECT_DIR/growth-status.sh"
  ok "写入 growth-status.sh"
}

# ===== 主流程 =====
echo ""
echo -e "${BOLD}${CYAN}╔════════════════════════════════════════════════════════╗${RESET}"
echo -e "${BOLD}${CYAN}║  🚀  GrowthDashboard 全局命令 ${ACTION}${RESET}"
echo -e "${BOLD}${CYAN}╚════════════════════════════════════════════════════════╝${RESET}"
echo ""
info "项目目录: $PROJECT_DIR"
info "安装目录: $INSTALL_BIN"
echo ""

# === 检查模式 ===
if [[ "$ACTION" == "check" ]]; then
  step "检查安装状态"
  echo ""
  info "项目文件:"
  for f in start-all.cjs stop-all.cjs; do
    if [[ -f "$PROJECT_DIR/$f" ]]; then
      ok "$f 存在"
    else
      err "$f 缺失"
    fi
  done

  echo ""
  info "全局命令:"
  for cmd in start-all stop-all growth-status; do
    if command_exists "$cmd"; then
      target="$(readlink -f "$(command -v "$cmd")" 2>/dev/null || echo unknown)"
      ok "$cmd 可执行 → $target"
    else
      err "$cmd 不可执行 (需 source rc 或重新登录)"
    fi
  done

  echo ""
  info "PATH 检查:"
  if echo "$PATH" | tr ':' '\n' | grep -qx "$INSTALL_BIN"; then
    ok "$INSTALL_BIN 已在 PATH 中"
  else
    warn "$INSTALL_BIN 不在当前 PATH 中"
  fi
  exit 0
fi

# === 卸载模式 ===
if [[ "$ACTION" == "uninstall" ]]; then
  step "卸载全局命令"
  remove_cmd "$INSTALL_BIN/start-all"
  remove_cmd "$INSTALL_BIN/stop-all"
  remove_cmd "$INSTALL_BIN/growth-status"
  echo ""
  ok "卸载完成"
  info "PATH 配置保留在 rc 文件中 (如需清理请手动删除)"
  exit 0
fi

# === 安装模式 ===
# 先做跨设备依赖检测，失败则退出（这是用户最关心的"能否一键安装"）
check_prerequisites

step "1/5 验证项目文件"
if ! verify_project_files; then
  err "[分支: 项目文件校验] 不完整，无法安装"
  err "   请确认你在正确的项目目录下运行此脚本"
  exit 1
fi
ok "[分支: 项目文件校验] 完整 (start-all.cjs + stop-all.cjs 存在)"

step "2/5 准备安装目录"
if ! mkdir -p "$INSTALL_BIN" 2>/dev/null; then
  err "[分支: 目录创建] 无法创建 $INSTALL_BIN"
  err "   解决方案: 检查 HOME 目录权限或手动 sudo mkdir -p $INSTALL_BIN"
  exit 1
fi
ok "[分支: 目录创建] $INSTALL_BIN 就绪"

step "3/5 创建全局命令"
# 检测 node 路径并嵌入 wrapper 以避免 PATH 失效时找不到 node
NODE_PATH=$(detect_node_path)
if [[ -z "$NODE_PATH" ]]; then
  err "[分支: Node 路径] node 不可用，无法创建 wrapper"
  exit 1
fi
info "[分支: Node 路径] $NODE_PATH"
install_wrapper "start-all" "$PROJECT_DIR/start-all.cjs"
install_wrapper "stop-all"  "$PROJECT_DIR/stop-all.cjs"
write_growth_status_script
install_symlink "growth-status" "$PROJECT_DIR/growth-status.sh"

step "4/5 配置 PATH"
current_rc=""
if current_rc=$(detect_shell_rc); then
  info "[分支: Shell RC] 检测到: $current_rc"
  ensure_local_bin_in_path "$current_rc"
else
  warn "[分支: Shell RC] 未找到 rc 文件，跳过 PATH 持久化"
  warn "   解决方案: 手动添加 export PATH=\"\$HOME/.local/bin:\$PATH\" 到你的 rc 文件"
  warn "   常见位置: ~/.zshrc, ~/.bashrc, ~/.profile"
fi

# 立即让当前 shell 也生效
case ":$PATH:" in
  *":$INSTALL_BIN:"*)
    ok "[分支: 当前 Shell PATH] 已包含 $INSTALL_BIN"
    ;;
  *)
    export PATH="$INSTALL_BIN:$PATH"
    info "[分支: 当前 Shell PATH] 已临时添加 (新终端需 source rc 或重新登录)"
    ;;
esac

step "5/5 验证安装"
echo ""
all_ok=true
for cmd in start-all stop-all growth-status; do
  if command_exists "$cmd"; then
    ok "[分支: 命令验证] $cmd 可用"
  else
    err "[分支: 命令验证] $cmd 不可用"
    err "   新终端请先运行: source ${current_rc:-~/.zshrc}"
    err "   或重新登录使 rc 生效"
    all_ok=false
  fi
done

# 显示版本/帮助（作为最终冒烟测试）
echo ""
echo -e "${DIM}--- start-all 头几行 (冒烟测试) ---${RESET}"
"$INSTALL_BIN/start-all" 2>&1 | head -3 || true
echo ""
echo -e "${DIM}--- stop-all 头几行 (冒烟测试) ---${RESET}"
"$INSTALL_BIN/stop-all" 2>&1 | head -3 || true

echo ""
echo -e "${BOLD}${GREEN}╔════════════════════════════════════════════════════════╗${RESET}"
if $all_ok; then
  echo -e "${BOLD}${GREEN}║  🎉  安装成功！现在可在任何目录使用：                  ║${RESET}"
else
  echo -e "${BOLD}${YELLOW}║  ⚠️  安装完成，但需要 source rc 文件生效               ║${RESET}"
fi
echo -e "${BOLD}${GREEN}╠════════════════════════════════════════════════════════╣${RESET}"
echo -e "${BOLD}${GREEN}║   ${BOLD}start-all${RESET}${BOLD}${GREEN}          # 启动服务                           ║${RESET}"
echo -e "${BOLD}${GREEN}║   ${BOLD}stop-all${RESET}${GREEN}           # 停止服务                           ║${RESET}"
echo -e "${BOLD}${GREEN}║   ${BOLD}growth-status${RESET}${GREEN}      # 查看状态                           ║${RESET}"
echo -e "${BOLD}${GREEN}╠════════════════════════════════════════════════════════╣${RESET}"
echo -e "${BOLD}${CYAN}║  跨设备支持: 在任何 Linux/macOS + Node.js 设备上     ║${RESET}"
echo -e "${BOLD}${CYAN}║  git clone 后运行一次 ./install.sh 即可使用            ║${RESET}"
echo -e "${BOLD}${CYAN}║  卸载: ./install.sh --uninstall                       ║${RESET}"
echo -e "${BOLD}${CYAN}║  健康检查: ./install.sh --check                       ║${RESET}"
echo -e "${BOLD}${GREEN}╚════════════════════════════════════════════════════════╝${RESET}"
echo ""

if ! $all_ok && [[ -n "$current_rc" ]]; then
  info "[分支: 后置提示] 使新终端生效: source $current_rc"
  info "或重新登录"
fi

# 清理临时变量
unset NODE_PATH 2>/dev/null || true
