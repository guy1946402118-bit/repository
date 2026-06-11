<!-- gitnexus:start -->
# GitNexus — 代码智能

本项目已由 GitNexus 索引为 **vibe-code-project**（21455 个符号，40644 个关系，300 个执行流）。使用 GitNexus MCP 工具来理解代码、评估影响并安全导航。

> 如果 GitNexus 工具提示索引已过期，请先在终端运行 `npx gitnexus analyze`。

## 必须执行

- **修改任何符号前必须运行影响分析。** 在修改函数、类或方法之前，运行 `gitnexus_impact({target: "symbolName", direction: "upstream"})` 并向用户报告影响范围（直接调用者、受影响的流程、风险等级）。
- **提交前必须运行 `gitnexus_detect_changes()`**，确认修改只影响预期的符号和执行流。
- **如果影响分析返回 HIGH 或 CRITICAL 风险，必须警告用户**，然后再继续修改。
- 探索不熟悉的代码时，使用 `gitnexus_query({query: "概念"})` 查找执行流，而不是用 grep 搜索。它会返回按流程分组、按相关性排序的结果。
- 需要某个符号的完整上下文（调用者、被调用者、参与的执行流）时，使用 `gitnexus_context({name: "symbolName"})`。

## 禁止执行

- **禁止**在没有先运行 `gitnexus_impact` 的情况下修改函数、类或方法。
- **禁止**忽略影响分析返回的 HIGH 或 CRITICAL 风险警告。
- **禁止**用查找替换来重命名符号 — 请使用 `gitnexus_rename`，它理解调用图。
- **禁止**在没有运行 `gitnexus_detect_changes()` 检查影响范围的情况下提交代码。

## 资源

| 资源 | 用途 |
|------|------|
| `gitnexus://repo/vibe-code-project/context` | 代码库概览，检查索引是否最新 |
| `gitnexus://repo/vibe-code-project/clusters` | 所有功能区域 |
| `gitnexus://repo/vibe-code-project/processes` | 所有执行流 |
| `gitnexus://repo/vibe-code-project/process/{name}` | 逐步执行追踪 |

## 命令行工具

| 任务 | 阅读此技能文件 |
|------|---------------|
| 理解架构 / "X 是怎么工作的？" | `.claude/skills/gitnexus/gitnexus-exploring/SKILL.md` |
| 影响范围 / "改了 X 会影响什么？" | `.claude/skills/gitnexus/gitnexus-impact-analysis/SKILL.md` |
| 追踪 Bug / "为什么 X 报错了？" | `.claude/skills/gitnexus/gitnexus-debugging/SKILL.md` |
| 重命名 / 提取 / 拆分 / 重构 | `.claude/skills/gitnexus/gitnexus-refactoring/SKILL.md` |
| 工具、资源、Schema 参考 | `.claude/skills/gitnexus/gitnexus-guide/SKILL.md` |
| 索引、状态、清理、Wiki 命令 | `.claude/skills/gitnexus/gitnexus-cli/SKILL.md` |

<!-- gitnexus:end -->