---
name: gitnexus-impact-analysis
description: "当用户想知道修改某处代码会导致什么破坏，或在编辑代码前需要安全分析时使用。示例：「修改 X 安全吗？」「谁依赖这个？」「会破坏什么？」"
---

# 使用 GitNexus 进行影响分析

## 何时使用

- "修改这个函数安全吗？"
- "如果我修改 X，会破坏什么？"
- "显示影响范围"
- "谁在使用这段代码？"
- 在进行非简单的代码修改之前
- 在提交之前——了解你的修改会影响什么

## 工作流程

```
1. gitnexus_impact({target: "X", direction: "upstream"})  → 查找依赖于此的内容
2. READ gitnexus://repo/{name}/processes                   → 检查受影响的执行流
3. gitnexus_detect_changes()                               → 将当前 git 变更映射到受影响的执行流
4. 评估风险并向用户报告
```

> 如果提示 "索引已过期" → 在终端中运行 `npx gitnexus analyze`。

## 检查清单

```
- [ ] gitnexus_impact({target, direction: "upstream"}) 查找依赖方
- [ ] 优先检查 d=1 项（这些会直接破坏）
- [ ] 检查高置信度（>0.8）的依赖关系
- [ ] READ processes 检查受影响的执行流
- [ ] gitnexus_detect_changes() 用于提交前检查
- [ ] 评估风险等级并向用户报告
```

## 理解输出

| 深度 | 风险等级         | 含义               |
| ---- | ---------------- | ------------------ |
| d=1  | **会破坏**       | 直接调用者/导入者  |
| d=2  | 可能受影响       | 间接依赖           |
| d=3  | 可能需要测试     | 传递性影响         |

## 风险评估

| 受影响范围                     | 风险等级   |
| ------------------------------ | ---------- |
| <5 个符号，少量执行流          | LOW        |
| 5-15 个符号，2-5 个执行流      | MEDIUM     |
| >15 个符号或大量执行流         | HIGH       |
| 关键路径（认证、支付等）       | CRITICAL   |

## 工具

**gitnexus_impact** — 符号影响范围的主要工具：

```
gitnexus_impact({
  target: "validateUser",
  direction: "upstream",
  minConfidence: 0.8,
  maxDepth: 3
})

→ d=1 (将会破坏):
  - loginHandler (src/auth/login.ts:42) [调用, 100%]
  - apiMiddleware (src/api/middleware.ts:15) [调用, 100%]

→ d=2 (可能受影响):
  - authRouter (src/routes/auth.ts:22) [调用, 95%]
```

**gitnexus_detect_changes** — 基于 git-diff 的影响分析：

```
gitnexus_detect_changes({scope: "staged"})

→ 已变更: 5 个符号，3 个文件
→ 受影响: LoginFlow, TokenRefresh, APIMiddlewarePipeline
→ 风险: MEDIUM
```

## 示例："修改 validateUser 会破坏什么？"

```
1. gitnexus_impact({target: "validateUser", direction: "upstream"})
   → d=1: loginHandler, apiMiddleware (将会破坏)
   → d=2: authRouter, sessionManager (可能受影响)

2. READ gitnexus://repo/my-app/processes
   → LoginFlow 和 TokenRefresh 涉及 validateUser

3. 风险: 2 个直接调用者，2 个执行流 = MEDIUM
```
