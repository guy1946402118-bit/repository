---
name: gitnexus-guide
description: "当用户询问 GitNexus 本身时使用 — 可用工具、如何查询知识图谱、MCP 资源、图模式或工作流参考。示例：\"GitNexus 有哪些可用工具？\"、\"如何使用 GitNexus？\""
---

# GitNexus 指南

GitNexus 所有 MCP 工具、资源及知识图谱模式的快速参考。

## 始终从这里开始

对于任何涉及代码理解、调试、影响分析或重构的任务：

1. **读取 `gitnexus://repo/{name}/context`** — 代码库概览 + 检查索引是否过期
2. **将你的任务与下方技能匹配** 并 **读取该技能文件**
3. **遵循技能的工作流和检查清单**

> 如果步骤 1 提示索引已过期，请先在终端运行 `npx gitnexus analyze`。

## 技能

| 任务                                         | 读取的技能       |
| -------------------------------------------- | ------------------- |
| 理解架构 / "X 是怎么工作的？" | `gitnexus-exploring`         |
| 影响范围 / "改了 X 会影响什么？"  | `gitnexus-impact-analysis`   |
| 追踪 Bug / "为什么 X 报错了？"             | `gitnexus-debugging`         |
| 重命名 / 提取 / 拆分 / 重构          | `gitnexus-refactoring`       |
| 工具、资源、模式参考           | `gitnexus-guide`（本文件） |
| 索引、状态、清理、Wiki CLI 命令      | `gitnexus-cli`               |

## 工具参考

| 工具             | 功能                                                        |
| ---------------- | ------------------------------------------------------------------------ |
| `query`          | 按执行流分组的代码智能 — 与某个概念相关的执行流 |
| `context`        | 符号 360 度视图 — 分类引用及其参与的执行流  |
| `impact`         | 符号影响范围 — 深度 1/2/3 会影响什么及置信度         |
| `detect_changes` | Git 差异影响 — 当前变更会影响什么                    |
| `rename`         | 多文件协调重命名，带置信度标记的编辑               |
| `cypher`         | 原始图查询（先读取 `gitnexus://repo/{name}/schema`）           |
| `list_repos`     | 发现已索引的仓库                                                   |

## 资源参考

轻量级读取（约 100-500 个 token），用于导航：

| 资源                                       | 内容                                   |
| ---------------------------------------------- | ----------------------------------------- |
| `gitnexus://repo/{name}/context`               | 统计信息、索引过期检查                    |
| `gitnexus://repo/{name}/clusters`              | 所有功能区域及内聚性分数 |
| `gitnexus://repo/{name}/cluster/{clusterName}` | 区域成员                              |
| `gitnexus://repo/{name}/processes`             | 所有执行流                       |
| `gitnexus://repo/{name}/process/{processName}` | 逐步追踪                        |
| `gitnexus://repo/{name}/schema`                | Cypher 图模式                   |

## 图模式

**节点：** File, Function, Class, Interface, Method, Community, Process
**边（通过 CodeRelation.type）：** CALLS, IMPORTS, EXTENDS, IMPLEMENTS, DEFINES, MEMBER_OF, STEP_IN_PROCESS

```cypher
MATCH (caller)-[:CodeRelation {type: 'CALLS'}]->(f:Function {name: "myFunc"})
RETURN caller.name, caller.filePath
```
