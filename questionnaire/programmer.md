# 程序岗信息采集问卷

> **填写人**：主程序 / 服务端负责人 / 客户端负责人
> **用途**：填写内容将写入项目知识库，供 AI 评审系统评估新功能的技术可行性和性能风险。
> **填写说明**：将 `[待填写]` 替换为实际内容。标注 `*` 的为必填项。

---

## 一、已有系统技术接口

> 写入目标：`config/project-knowledge/existing-systems.md`

### 1.1 Agent 生命周期接口 *

**要求**：Agent 创建、状态管理、销毁的核心接口和数据模型。

**示例**（AIvilization）：
> **Agent Profile 统一数据模型**：
> ```
> {
>   "dynamic_state": {
>     "energy": float,         // 精力
>     "satiety": float,        // 饱食
>     "health": float,         // 健康
>     "education": float,      // 教育积分
>     "currency": float,       // 金币余额
>     "residential_tier": int, // 住宅等级
>     "job": string,           // 当前职业
>     "inventory": {}          // 背包
>   },
>   "short_term_memory": [],   // 近期行动结果
>   "long_term_memory": {}     // 价值观/性格/习惯/社交记录
> }
> ```
>
> **关键接口**：
> - `AgentService.create(profile_config)` — 创建 Agent
> - `AgentService.get_state(agent_id)` — 获取动态状态
> - `AgentService.update_state(agent_id, changes)` — 更新状态（事务性）
>
> **约束**：
> - 所有属性变更须通过统一接口，禁止直接写 DB
> - Profile 变更自动记录日志

**填写**：

**数据模型**：
```
[待填写]
```

**关键接口**：
[待填写]

**约束**：
[待填写]

---

### 1.2 认知架构接口 *

**要求**：Agent 的记忆、规划、行动三大模块的核心接口。这是此类游戏的"引擎核心"，新功能必须与之对接。

**示例**：
> **双过程记忆**：
> - `STM.record(action, outcome)` — 记录行动结果到短期记忆
> - `STM.query(context)` — 按上下文检索近期经验
> - `LTM.consolidate(stm_entries)` — 将短期记忆沉淀为长期记忆
> - `LTM.retrieve(query)` — 语义检索长期记忆
>
> **层级分支思维规划器（BTP）**：
> - 战略分解层：长期目标 → 并行目标分支（个人发展/生产/交易/社交）
> - 优先排序层：子任务按实时状态（生理/库存/市场价格）排序
> - 原子行动层：抽象目标 → 具体可执行的原子动作序列
> - 冲突解决层：跨分支冲突按贡献度、紧急度、资源约束排优先级
>
> **行动模拟器**：
> - `Simulator.validate(action_plan)` — 预执行验证，反事实模拟
> - 失败修复：缓存启发式修复 → 反应式纠正（两阶段自适应）
>
> **约束**：
> - 新系统若需 Agent 自主使用，必须在 BTP 中注册对应的目标分支或行动类型
> - 新行动类型需提供行动模拟器的验证规则

**填写**：

**记忆系统接口**：
[待填写]

**规划系统接口**：
[待填写]

**行动系统接口**：
[待填写]

**约束**：
[待填写]

---

### 1.3 经济/交易系统接口 *

**要求**：交易、定价、货币操作的核心接口。

**示例**：
> - `AMM.buy(agent_id, commodity, quantity)` — 买入，销毁货币
> - `AMM.sell(agent_id, commodity, quantity)` — 卖出，铸造货币
> - `AMM.get_price(commodity)` — 查询边际价格
> - `AMM.get_slippage(commodity, quantity)` — 查询预估滑点
> - `EconomyMonitor.get_inflation(category)` — 查询通胀率
>
> **约束**：所有交易必须通过 AMM，禁止绕行。

**填写**：

[待填写]

---

### 1.4 生产系统接口 *

**要求**：生产执行、配方查询、背包管理的核心接口。

**示例**：
> - `Production.get_recipe(product)` — 查询配方
> - `Production.execute(agent_id, product, quantity)` — 执行生产，按 Leontief 函数扣除投入
> - `Production.get_efficiency(agent_id)` — 查询当前效率（受生理状态调制）
> - `Inventory.add(agent_id, item, count, source)` — 添加物品
> - `Inventory.remove(agent_id, item, count, reason)` — 移除物品
> - `Inventory.query(agent_id, filter)` — 查询背包

**填写**：

[待填写]

---

### 1.5 职业系统接口

**要求**：求职、离职、工资发放、资格检查的核心接口。

**示例**：
> - `Career.check_eligibility(agent_id, job_tier)` — 双重门槛检查（住宅+知识）
> - `Career.apply(agent_id, job_tier)` — 申请（受住宅等级限制次数）
> - `Career.calculate_wage(agent_id)` — 计算工资（静态/动态两种 regime）
> - `Career.get_threshold(job_tier)` — 查询当前动态知识门槛

**填写**：

[待填写]

---

### 1.6 住宅系统接口

**要求**：住宅升级、等级查询、解锁内容查询的接口。

**填写**：

[待填写]

---

### 1.7 社交系统接口

**要求**：Agent 间对话、关系管理的接口。

**示例**：
> - `Social.initiate_dialogue(agent_id, target_id, topic)` — 发起对话
> - `Social.get_relationships(agent_id)` — 查询关系列表
> - `Social.update_relationship(agent_id, target_id, interaction_result)` — 更新关系记录

**填写**：

[待填写]

---

### 1.8 Human-in-the-loop 接口 *

**要求**：玩家指令注入 Agent 行为系统的接口和传播机制。

**示例**：
> - `HITL.set_strategic_goal(agent_id, goal_text)` — 长期目标，整合到 BTP 顶层
> - `HITL.send_command(agent_id, command_text)` — 即时指令，绕过完整 BTP
>
> **传播机制**：效果通过记忆传播，不直接覆盖状态。Agent 的理解-执行存在偏差（设计意图）。

**填写**：

[待填写]

---

## 二、技术规范

> 写入目标：`config/project-knowledge/tech-conventions.md`

### 2.1 LLM 调用架构 *

**要求**：Agent 决策使用的 LLM 模型、调用方式、资源约束。

**需要回答**：
- 使用什么模型？（型号/版本）
- 每次决策的 prompt 模板结构？
- Token 预算？（input/output 分别多少）
- 每 Agent 每 tick 最多调用几次？
- 月度 API 成本预算或控制策略？

**填写**：

- 模型：[待填写]
- Prompt 结构：[待填写]
- Token 预算：input < [X] tokens, output < [Y] tokens
- 调用频率：每 Agent 每 tick 最多 [N] 次
- 成本控制：[待填写]

---

### 2.2 并发与规模 *

**要求**：系统需要支持的同时运行规模。

**填写**：

- 同时运行 Agent 数：[待填写]
- 交易吞吐量（TPS）：[待填写]
- 系统 tick 间隔：[待填写] 秒/tick
- 时间压缩比：[待填写]

---

### 2.3 数据存储方案 *

**要求**：各类数据使用什么存储方案？

**示例**：

| 数据类型 | 存储方案 | 读写频率 | 说明 |
|---------|---------|---------|------|
| Agent Profile | PostgreSQL + Redis 缓存 | 高频读写 | 每 tick 更新 |
| 交易记录 | Kafka → ClickHouse | 高频写 | 经济分析 |
| 短期记忆 | Redis | 极高频 | 每次决策读写 |
| 长期记忆 | 向量数据库(Milvus/Pinecone) | 中频 | RAG 检索 |
| 配置数据 | JSON 配置表 | 低频读 | 支持热更新 |
| 市场数据 | 时序数据库(InfluxDB) | 高频写，中频读 | 价格历史 |

**填写**：

| 数据类型 | 存储方案 | 读写频率 | 说明 |
|---------|---------|---------|------|
| | | | |
| | | | |
| | | | |
| | | | |

---

### 2.4 服务架构 *

**要求**：整体服务部署架构。

**需要回答**：
- 单体/微服务？
- 服务间通信方式？（gRPC/REST/消息队列）
- 部署方式？（K8s/VM/Serverless）
- Agent 模拟运行在哪里？（独立进程/Worker Pool）

**填写**：

[待填写]

---

### 2.5 客户端/前端方案

**要求**：客户端技术栈和关键约束。

**需要回答**：
- Web/原生/混合？
- 前端框架？
- 实时通信方式？（WebSocket/SSE/轮询）
- 渲染方案？（Canvas/WebGL/DOM）

**填写**：

[待填写]

---

### 2.6 性能红线表 *

**要求**：各关键指标的性能上限值。

**示例**：

| 指标 | 红线 | 说明 |
|------|------|------|
| 单 Agent 决策延迟 | < 2000ms | 含 LLM 调用 |
| AMM 交易处理延迟 | < 50ms | 纯计算 |
| Tick 计算总时间 | < tick 间隔 | 否则模拟掉帧 |
| 单 Agent 内存占用 | < 5MB | 含 Profile+STM |
| LLM API 月成本 | < ¥X | 运营可持续 |
| 数据库查询 RT | < 50ms | P99 |
| WebSocket 推送延迟 | < 200ms | 状态同步 |

**填写**：

| 指标 | 红线 | 说明 |
|------|------|------|
| | | |
| | | |
| | | |

---

### 2.7 开发流程

**要求**：新功能的标准开发流程。

**示例**：
> 功能设计 → Agent 行为验证（小规模模拟，100 Agent） → 经济模型验证（AMM 影响评估） → Code Review → QA 测试 → 小规模上线（1000 Agent） → 全量上线

**填写**：

[待填写]

---

### 2.8 新系统技术对接标准

**要求**：新系统在技术层面必须满足的对接要求。

**示例**：
> - 所有新行动类型必须在 BTP 行动注册表中注册
> - 所有新资源必须在 AMM 中开池
> - 所有状态变更通过统一接口，自动记录日志
> - 必须提供 GM 命令用于测试
> - 配置参数走热更新配置表，禁止硬编码
> - 异常行为有熔断机制（如 LLM 调用死循环保护）

**填写**：

[待填写]
