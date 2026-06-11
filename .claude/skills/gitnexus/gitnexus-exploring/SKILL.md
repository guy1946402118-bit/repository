---
name: gitnexus-exploring
description: "当用户询问代码如何工作、想要理解架构、追踪执行流或探索代码库中不熟悉的部分时使用。示例：\"X 是怎么工作的？\"、\"什么调用了这个函数？\"、\"给我看看认证流程\""
---

# 使用 GitNexus 探索代码库

## 何时使用

- "认证是怎么工作的？"
- "项目结构是什么？"
- "给我看看主要组件"
- "数据库逻辑在哪里？"
- 理解你之前没见过的代码

## 工作流

```
1. READ gitnexus://repos                          → 发现已索引的仓库
2. READ gitnexus://repo/{name}/context             → 代码库概览，检查索引是否过期
3. gitnexus_query({query: "<你想理解的内容>"})  → 查找相关的执行流
4. gitnexus_context({name: "<symbol>"})            → 深入了解特定符号
5. READ gitnexus://repo/{name}/process/{name}      → 追踪完整执行流
```

> 如果步骤 2 显示 "索引已过期" → 在终端运行 `npx gitnexus analyze`。

## 检查清单

```
- [ ] READ gitnexus://repo/{name}/context
- [ ] gitnexus_query 查询你想理解的概念
- [ ] 审查返回的 processes（执行流）
- [ ] gitnexus_context 查看关键符号的调用者/被调用者
- [ ] READ process 资源获取完整执行追踪
- [ ] 阅读源文件了解实现细节
```

## 资源

| 资源                                    | 获取内容                                                 |
| --------------------------------------- | ------------------------------------------------------- |
| `gitnexus://repo/{name}/context`        | 统计信息、索引过期警告（约 150 个 token）                    |
| `gitnexus://repo/{name}/clusters`       | 所有功能区域及内聚性评分（约 300 个 token）                  |
| `gitnexus://repo/{name}/cluster/{name}` | 区域成员及文件路径（约 500 个 token）                        |
| `gitnexus://repo/{name}/process/{name}` | 逐步执行追踪（约 200 个 token）                              |

## 工具

**gitnexus_query** — 查找与某个概念相关的执行流：

```
gitnexus_query({query: "payment processing"})
→ 执行流: CheckoutFlow, RefundFlow, WebhookHandler
→ 符号按执行流分组，附带文件位置
```

**gitnexus_context** — 符号的 360 度全景视图：

```
gitnexus_context({name: "validateUser"})
→ 传入调用: loginHandler, apiMiddleware
→ 传出调用: checkToken, getUserById
→ 执行流: LoginFlow (步骤 2/5), TokenRefresh (步骤 1/3)
```

## 示例："支付处理是怎么工作的？"

```
1. READ gitnexus://repo/my-app/context       → 918 个符号，45 个执行流
2. gitnexus_query({query: "payment processing"})
   → CheckoutFlow: processPayment → validateCard → chargeStripe
   → RefundFlow: initiateRefund → calculateRefund → processRefund
3. gitnexus_context({name: "processPayment"})
   → 传入: checkoutHandler, webhookHandler
   → 传出: validateCard, chargeStripe, saveTransaction
4. 阅读 src/payments/processor.ts 了解实现细节
```
