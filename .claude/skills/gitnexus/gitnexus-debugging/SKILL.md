---
name: gitnexus-debugging
description: "当用户正在调试 Bug、追踪错误，或询问某功能为何失败时使用。示例：\"为什么 X 失败了？\"、\"这个错误来自哪里？\"、\"追踪这个 Bug\""
---

# 使用 GitNexus 调试

## 何时使用

- "为什么这个函数失败了？"
- "追踪这个错误的来源"
- "谁调用了这个方法？"
- "这个端点返回 500"
- 调查 Bug、错误或异常行为

## 工作流

```
1. gitnexus_query({query: "<error or symptom>"})            → 查找相关执行流
2. gitnexus_context({name: "<suspect>"})                    → 查看调用者/被调用者/流程
3. READ gitnexus://repo/{name}/process/{name}                → 追踪执行流
4. gitnexus_cypher({query: "MATCH path..."})                 → 按需自定义追踪
```

> 如果提示 "索引已过期" → 在终端运行 `npx gitnexus analyze`。

## 检查清单

```
- [ ] 理解症状（错误信息、异常行为）
- [ ] gitnexus_query 搜索错误文本或相关代码
- [ ] 从返回的流程中定位可疑函数
- [ ] gitnexus_context 查看调用者和被调用者
- [ ] 如适用，通过 process 资源追踪执行流
- [ ] 如需自定义调用链追踪，使用 gitnexus_cypher
- [ ] 阅读源文件确认根本原因
```

## 调试模式

| 症状               | GitNexus 方法                                                |
| ------------------ | ------------------------------------------------------------ |
| 错误信息           | `gitnexus_query` 搜索错误文本 → 对抛出位置使用 `context`     |
| 返回值错误         | 对该函数使用 `context` → 追踪被调用者的数据流                |
| 间歇性故障         | `context` → 查找外部调用、异步依赖                           |
| 性能问题           | `context` → 查找被大量调用的符号（热点路径）                 |
| 近期回归           | `detect_changes` 查看你的修改影响了什么                      |

## 工具

**gitnexus_query** — 查找与错误相关的代码：

```
gitnexus_query({query: "payment validation error"})
→ 执行流: CheckoutFlow, ErrorHandling
→ 符号: validatePayment, handlePaymentError, PaymentException
```

**gitnexus_context** — 可疑符号的完整上下文：

```
gitnexus_context({name: "validatePayment"})
→ 传入调用: processCheckout, webhookHandler
→ 传出调用: verifyCard, fetchRates (外部 API!)
→ 执行流: CheckoutFlow (步骤 3/7)
```

**gitnexus_cypher** — 自定义调用链追踪：

```cypher
MATCH path = (a)-[:CodeRelation {type: 'CALLS'}*1..2]->(b:Function {name: "validatePayment"})
RETURN [n IN nodes(path) | n.name] AS chain
```

## 示例："支付端点间歇性返回 500"

```
1. gitnexus_query({query: "payment error handling"})
   → 执行流: CheckoutFlow, ErrorHandling
   → 符号: validatePayment, handlePaymentError

2. gitnexus_context({name: "validatePayment"})
   → 传出调用: verifyCard, fetchRates (外部 API!)

3. READ gitnexus://repo/my-app/process/CheckoutFlow
   → 步骤 3: validatePayment → 调用 fetchRates (外部)

4. 根本原因：fetchRates 调用外部 API 时未设置适当的超时
```
