#!/bin/bash

# ============================================================
#  PentAGI 仓库克隆与提示词提取脚本 (Bash 版)
# ============================================================

set -e

RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[0;33m'
CYAN='\033[0;36m'
GRAY='\033[1;30m'
WHITE='\033[1;37m'
NC='\033[0;33m'

PROJECT_ROOT=$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)
TARGET_DIR="$PROJECT_ROOT/pentagi"
SKILL_DIR="$PROJECT_ROOT/.trae/skills"

echo -e "${CYAN}╔══════════════════════════════════════════════╗${NC}"
echo -e "${CYAN}║       PentAGI 渗透测试提示词提取工具          ║${NC}"
echo -e "${CYAN}╚══════════════════════════════════════════════╝${NC}"
echo ""

echo -e "${YELLOW}[1/4] 克隆 pentagi 仓库...${NC}"
if [ -d "$TARGET_DIR" ]; then
    echo -e "${GRAY}目录已存在，拉取最新代码...${NC}"
    (cd "$TARGET_DIR" && git pull)
else
    git clone https://github.com/vxcontrol/pentagi.git "$TARGET_DIR"
fi
echo -e "${GREEN}完成！仓库路径: $TARGET_DIR${NC}"

echo ""
echo -e "${YELLOW}[2/4] 提取提示词模板 (backend/pkg/templates/prompts/)${NC}"
TEMPLATE_DIR="$TARGET_DIR/backend/pkg/templates/prompts"
if [ -d "$TEMPLATE_DIR" ]; then
    template_files=("$TEMPLATE_DIR"/*.tmpl)
    echo -e "${GRAY}找到 ${#template_files[@]} 个模板文件:${NC}"
    for file in "${template_files[@]}"; do
        if [ -f "$file" ]; then
            size_kb=$(du -k "$file" | cut -f1)
            echo -e "${WHITE}  - $(basename "$file") ($size_kb KB)${NC}"
        fi
    done
fi

echo ""
echo -e "${YELLOW}[3/4] 创建提示词汇总...${NC}"
EXTRACT_DIR="$TARGET_DIR/extracted"
mkdir -p "$EXTRACT_DIR"

KEY_FILES=(
    "backend/pkg/templates/prompts/pentester.tmpl"
    "backend/pkg/templates/prompts/primary_agent.tmpl"
    "backend/pkg/templates/prompts/adviser.tmpl"
    "backend/pkg/templates/prompts/assistant.tmpl"
    "backend/pkg/templates/prompts/coder.tmpl"
    "backend/pkg/templates/prompts/enricher.tmpl"
    "backend/pkg/templates/prompts/generator.tmpl"
    "backend/pkg/templates/prompts/installer.tmpl"
    "backend/pkg/templates/prompts/memorist.tmpl"
    "backend/pkg/templates/prompts/refiner.tmpl"
    "backend/pkg/templates/prompts/reflector.tmpl"
    "backend/pkg/templates/prompts/reporter.tmpl"
    "backend/pkg/templates/prompts/searcher.tmpl"
    "backend/pkg/templates/prompts/summarizer.tmpl"
    "examples/prompts/base_web_pentest.md"
    "CLAUDE.md"
    "README.md"
)

for file in "${KEY_FILES[@]}"; do
    src_path="$TARGET_DIR/$file"
    target_subdir="$EXTRACT_DIR/$(dirname "$file")"
    mkdir -p "$target_subdir"
    
    if [ -f "$src_path" ]; then
        cp "$src_path" "$target_subdir"
        echo -e "${GRAY}已复制: $file${NC}"
    else
        echo -e "${YELLOW}跳过 (未找到): $file${NC}"
    fi
done

echo ""
echo -e "${GREEN}[4/4] 提取完毕！${NC}"
echo ""
echo -e "${CYAN}══════════════════════════════════════════════${NC}"
echo -e "${CYAN}总结${NC}"
echo -e "${CYAN}══════════════════════════════════════════════${NC}"
echo ""
echo -e "${WHITE}仓库位置:     $TARGET_DIR${NC}"
echo -e "${WHITE}提取到:       $EXTRACT_DIR${NC}"
echo -e "${WHITE}参考技能目录: $SKILL_DIR${NC}"
echo ""
echo -e "${YELLOW}已创建的 3 个参考技能:${NC}"
echo -e "${GRAY}  - pentest-methodology   (渗透测试方法论)${NC}"
echo -e "${GRAY}  - pentest-agent-system  (多Agent系统架构)${NC}"
echo -e "${GRAY}  - pentest-toolchain     (安全工具链)${NC}"
echo ""
echo -e "${CYAN}下一步:${NC}"
echo -e "${WHITE}  1. 查看提取的提示词: $EXTRACT_DIR${NC}"
echo -e "${WHITE}  2. 进入项目目录: cd $TARGET_DIR${NC}"
echo -e "${WHITE}  3. 查阅 README.md 了解系统配置说明${NC}"
echo ""