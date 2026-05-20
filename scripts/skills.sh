#!/bin/bash

# ============================================================
#  GrowthDashboard 技能管理中心 v4.0 (Bash 版)
# ============================================================

RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[0;33m'
CYAN='\033[0;36m'
GRAY='\033[1;30m'
WHITE='\033[1;37m'
NC='\033[0m'

declare -A category_info=(
    ["gitnexus"]="代码智能|代码图谱分析、影响评估、重构导航"
    ["understand"]="知识图谱|代码库理解、知识图谱可视化"
    ["dev-core"]="开发核心工具|代码审查、TDD、重构、诊断"
    ["documents"]="办公文件|Word、Excel、PPT、PDF"
    ["writing"]="内容写作|文章创作、叙事结构、编辑润色"
    ["project"]="项目管理|PRD、Issue、Sprint 管理"
    ["pentest"]="渗透测试|安全测试方法论、多 Agent 架构、工具链"
    ["metagpt"]="多智能体架构|角色协作、SOP 工作流、Action 系统"
)

declare -a skills_gitnexus=(gitnexus-cli gitnexus-debugging gitnexus-exploring gitnexus-guide gitnexus-impact-analysis gitnexus-refactoring)
declare -a skills_understand=(understand understand-chat understand-dashboard understand-diff understand-domain understand-explain understand-knowledge understand-onboard)
declare -a skills_dev_core=(caveman code-simplifier diagnose grill-me improve-codebase-architecture karpathy-guidelines prototype qa review tdd zoom-out coach master-orchestrator)
declare -a skills_documents=(docx pdf pptx xlsx)
declare -a skills_writing=(edit-article write-a-skill writing-beats writing-fragments writing-shape skill-creator find-skills)
declare -a skills_project=(to-issues to-prd triage manager)
declare -a skills_pentest=(pentest-methodology pentest-agent-system pentest-toolchain)
declare -a skills_metagpt=(metagpt-architecture metagpt-role-action metagpt-sop)

get_skill_count() {
    local cat="$1"
    case "$cat" in
        gitnexus) echo "${#skills_gitnexus[@]}" ;;
        understand) echo "${#skills_understand[@]}" ;;
        dev-core) echo "${#skills_dev_core[@]}" ;;
        documents) echo "${#skills_documents[@]}" ;;
        writing) echo "${#skills_writing[@]}" ;;
        project) echo "${#skills_project[@]}" ;;
        pentest) echo "${#skills_pentest[@]}" ;;
        metagpt) echo "${#skills_metagpt[@]}" ;;
        *) echo "0" ;;
    esac
}

get_skill_list() {
    local cat="$1"
    case "$cat" in
        gitnexus) echo "${skills_gitnexus[@]}" ;;
        understand) echo "${skills_understand[@]}" ;;
        dev-core) echo "${skills_dev_core[@]}" ;;
        documents) echo "${skills_documents[@]}" ;;
        writing) echo "${skills_writing[@]}" ;;
        project) echo "${skills_project[@]}" ;;
        pentest) echo "${skills_pentest[@]}" ;;
        metagpt) echo "${skills_metagpt[@]}" ;;
        *) echo "" ;;
    esac
}

show_stats() {
    echo -e "${CYAN}╔══════════════════════════════════════════════╗${NC}"
    echo -e "${CYAN}║     GrowthDashboard 技能管理中心 v4.0        ║${NC}"
    echo -e "${CYAN}╚══════════════════════════════════════════════╝${NC}"
    echo ""
    echo -e "${CYAN}技能统计信息${NC}"
    echo ""
    
    local gitnexus_count=$(get_skill_count gitnexus)
    local understand_count=$(get_skill_count understand)
    local dev_core_count=$(get_skill_count dev-core)
    local documents_count=$(get_skill_count documents)
    local writing_count=$(get_skill_count writing)
    local project_count=$(get_skill_count project)
    local pentest_count=$(get_skill_count pentest)
    local metagpt_count=$(get_skill_count metagpt)
    
    local builtin_total=$((gitnexus_count + understand_count + dev_core_count + documents_count + writing_count + project_count))
    
    echo -e "${GRAY}按来源分类:${NC}"
    echo -e "  ${GREEN}内置 (Trae/Claude Code):${NC} ${WHITE}$builtin_total${NC}"
    echo -e "    gitnexus: $gitnexus_count, understand: $understand_count, dev-core: $dev_core_count"
    echo -e "    documents: $documents_count, writing: $writing_count, project: $project_count"
    echo -e "  ${GREEN}PentAGI (渗透测试):${NC} ${WHITE}$pentest_count${NC}"
    echo -e "  ${GREEN}MetaGPT (多智能体):${NC} ${WHITE}$metagpt_count${NC}"
    echo ""
    echo -e "${GRAY}按功能分类:${NC}"
    
    for cat in gitnexus understand dev-core documents writing project pentest metagpt; do
        IFS='|' read -r name desc <<< "${category_info[$cat]}"
        count=$(get_skill_count "$cat")
        echo -e "  ${GREEN}[$cat] $name:${NC} ${WHITE}$count${NC} 个技能"
        echo -e "    ${GRAY}$desc${NC}"
    done
    echo ""
}

show_list() {
    local sub_param="$1"
    if [ -n "$sub_param" ] && [ -n "${category_info[$sub_param]}" ]; then
        IFS='|' read -r name desc <<< "${category_info[$sub_param]}"
        count=$(get_skill_count "$sub_param")
        echo -e "${CYAN}$name${NC}"
        echo -e "${GRAY}$desc${NC}"
        echo ""
        echo -e "${WHITE}技能列表 ($count 个):${NC}"
        for s in $(get_skill_list "$sub_param"); do
            echo -e "  ${GREEN}✓ $s${NC}"
        done
    else
        echo -e "${CYAN}可用分类:${NC}"
        echo ""
        for cat in gitnexus understand dev-core documents writing project pentest metagpt; do
            IFS='|' read -r name desc <<< "${category_info[$cat]}"
            count=$(get_skill_count "$cat")
            echo -e "  ${GREEN}[$cat] $name ($count 个)${NC}"
        done
        echo ""
        echo -e "${GRAY}用法: $0 列表 <分类名>${NC}"
    fi
}

search_skills() {
    local keyword="$1"
    if [ -z "$keyword" ]; then
        echo -e "${RED}用法: $0 搜索 <关键词>${NC}"
        return
    fi
    
    echo -e "${CYAN}搜索结果: '$keyword'${NC}"
    echo ""
    local found=0
    
    for cat in gitnexus understand dev-core documents writing project pentest metagpt; do
        IFS='|' read -r name desc <<< "${category_info[$cat]}"
        for s in $(get_skill_list "$cat"); do
            if echo "$s" | grep -qi "$keyword"; then
                echo -e "  ${GREEN}✓ $s${NC} ${GRAY}($name)${NC}"
                found=1
            fi
        done
    done
    
    if [ "$found" -eq 0 ]; then
        echo -e "  ${RED}未找到匹配的技能${NC}"
    fi
    echo ""
}

show_help() {
    echo -e "${CYAN}GrowthDashboard 技能管理中心${NC}"
    echo ""
    echo -e "${YELLOW}使用方式:${NC}"
    echo -e "  $0                    # 显示统计信息"
    echo -e "  $0 统计               # 显示技能统计"
    echo -e "  $0 列表               # 列出所有分类"
    echo -e "  $0 列表 <分类名>      # 列出指定分类的技能"
    echo -e "  $0 搜索 <关键词>      # 搜索技能"
    echo -e "  $0 帮助               # 显示此帮助"
    echo ""
    echo -e "${GRAY}可用分类: gitnexus, understand, dev-core, documents, writing, project, pentest, metagpt${NC}"
}

if [ $# -eq 0 ]; then
    show_stats
    exit 0
fi

case "$1" in
    "统计")
        show_stats
        ;;
    "列表")
        show_list "$2"
        ;;
    "搜索")
        search_skills "$2"
        ;;
    "帮助")
        show_help
        ;;
    *)
        show_help
        ;;
esac