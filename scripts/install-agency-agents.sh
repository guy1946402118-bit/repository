#!/bin/bash

# ============================================================
#  Agency Agents 安装脚本 (Bash 版)
# ============================================================

set -e

RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[0;33m'
CYAN='\033[0;36m'
GRAY='\033[1;30m'
WHITE='\033[1;37m'
NC='\033[0m'

REPO_PATH="/tmp/agency-agents"
TARGET_PATH=$(cd "$(dirname "${BASH_SOURCE[0]}")/../.trae/skills" && pwd)

echo -e "${CYAN}╔══════════════════════════════════════════════╗${NC}"
echo -e "${CYAN}║        Agency Agents 技能安装工具            ║${NC}"
echo -e "${CYAN}╚══════════════════════════════════════════════╝${NC}"
echo ""
echo -e "${YELLOW}注意：技能已安装。仅当需要从新克隆重新安装时才运行。${NC}"
echo -e "${GRAY}源路径: $REPO_PATH${NC}"
echo -e "${GRAY}目标:   $TARGET_PATH${NC}"
echo ""

SKIP_DIRS=("scripts" "examples" "integrations" ".github")
SKIP_FILES=("README.md" "EXECUTIVE-BRIEF.md" "QUICKSTART.md" "nexus-strategy.md" "CONTRIBUTING.md" "CONTRIBUTING_zh-CN.md" "SECURITY.md")
PREFIXES=("engineering" "design" "product" "marketing" "sales" "finance" "strategy" "project-management" "support" "testing" "academic" "game-development" "spatial-computing" "specialized" "paid-media")

find_files() {
    find "$REPO_PATH" -type f -name "*.md" | while read -r file; do
        dir=$(dirname "$file")
        filename=$(basename "$file")
        
        skip=0
        for exclude in "${SKIP_DIRS[@]}"; do
            if echo "$dir" | grep -q "/$exclude/" || echo "$dir" | grep -q "/$exclude$"; then
                skip=1
                break
            fi
        done
        
        if [ "$skip" -eq 0 ]; then
            for exclude in "${SKIP_FILES[@]}"; do
                if [ "$filename" = "$exclude" ]; then
                    skip=1
                    break
                fi
            done
        fi
        
        if [ "$skip" -eq 0 ]; then
            echo "$file"
        fi
    done
}

ALL_FILES=($(find_files))
echo -e "${GREEN}找到 ${#ALL_FILES[@]} 个 Agent 文件${NC}"
echo ""

installed=0
skipped=0

for file in "${ALL_FILES[@]}"; do
    rel_path="${file#$REPO_PATH/}"
    
    category=$(dirname "$rel_path")
    if echo "$category" | grep -q "/"; then
        category=$(basename "$category")
    fi
    
    basename=$(basename "$file" .md)
    skill_name="$basename"
    
    for prefix in "${PREFIXES[@]}"; do
        if echo "$skill_name" | grep -q "^$prefix-"; then
            skill_name="${skill_name#$prefix-}"
            break
        fi
    done
    
    content=$(cat "$file")
    
    if [ ${#content} -lt 100 ]; then
        echo -e "${GRAY}跳过 (太小): $rel_path${NC}"
        ((skipped++))
        continue
    fi
    
    title=""
    while IFS= read -r line; do
        trimmed=$(echo "$line" | sed 's/^[[:space:]]*//;s/[[:space:]]*$//')
        if echo "$trimmed" | grep -q '^# '; then
            title=$(echo "$trimmed" | sed 's/^# //')
            if [ ${#title} -gt 100 ]; then
                title="${title:0:97}..."
            fi
            break
        fi
    done <<< "$content"
    
    if [ -z "$title" ]; then
        title="$skill_name"
    fi
    title=$(echo "$title" | sed 's/"/'\''/g')
    
    brief_desc=$(echo "$skill_name" | tr '-' ' ')
    desc="Agent: $title. 分类: $category. 当用户提到 $brief_desc 时使用。"
    if [ ${#desc} -gt 250 ]; then
        desc="${desc:0:247}..."
    fi
    
    new_content="---\n名称: $skill_name\n描述: $desc\n---\n\n$content"
    
    skill_dir="$TARGET_PATH/$skill_name"
    mkdir -p "$skill_dir"
    
    output_file="$skill_dir/SKILL.md"
    echo -e "$new_content" > "$output_file"
    
    ((installed++))
    if [ $((installed % 20)) -eq 0 ]; then
        echo -e "${GRAY}已安装 $installed 个...${NC}"
    fi
done

echo ""
echo -e "${CYAN}══════════════════════════════════════════════${NC}"
echo -e "${GREEN}安装完成！${NC}"
echo -e "${WHITE}已安装: $installed 个${NC}"
echo -e "${GRAY}已跳过: $skipped 个${NC}"
echo ""