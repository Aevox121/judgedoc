# Skill与后端接口设计

> T-0033 设计产出 | 版本 v1.0 | 2026-03-05

---

## 1. 概述

本文档定义系统中 **Skill入口**、**Web后端REST API**、**评审会话管理** 和 **数据流转协议** 的详细设计。

### 1.1 架构定位

```
用户 ──→ Claude Code CLI ──→ Skill (SKILL.md) ──→ 子Agent × 5 + 脚本
  │                                                   │
  │                                                   ▼
  │                                              .review/ 目录
  │                                                   │
  └──→ 浏览器 ──→ Web前端 ──→ FastAPI后端 ────────────┘
                                (只读轮询)
```

- **Skill** 是评审的执行引擎，运行在 Claude Code 会话中
- **Web后端** 是只读的数据服务层，从 `.review/` 目录读取文件并提供 REST API
- **Web前端** 通过轮询后端来展示实时评审进度和最终结果
- Skill 和 Web 之间通过 **文件系统** 解耦，无需直接通信

### 1.2 设计原则

- **文件系统即数据库**：所有评审数据以JSON文件形式存储在 `.review/` 目录
- **只读API**：Web后端不修改评审数据，只读取和转换
- **状态推断**：后端通过检查文件存在性推断评审阶段，无需额外状态存储
- **无鉴权**：本地开发工具，不需要用户认证

---

## 2. Skill 入口设计

### 2.1 Skill 文件

```
.claude/skills/review-doc/SKILL.md
```

### 2.2 调用方式

```
/review-doc <文档路径> [文档类型]
```

参数说明：
| 参数 | 必填 | 默认值 | 说明 |
|------|------|--------|------|
| 文档路径 | 是 | - | 待评审Markdown文件的相对或绝对路径 |
| 文档类型 | 否 | 系统策划 | 可选：系统策划 / 数值策划 / 关卡策划 / 运营策划 |

### 2.3 执行流程

详见 SKILL.md 和 design/agent-team.md 第2节。核心步骤：

```
初始化 → 文档解析 → Round 1 并行评审 → 收敛检查 → [Round N 讨论]*
       → 评分计算 → 制作人汇总 → 报告生成 → 输出
```

### 2.4 Skill 产出的文件

Skill 执行过程中按顺序产生以下文件：

| 顺序 | 文件 | 产生时机 | 说明 |
|------|------|---------|------|
| 1 | `.review/meta.json` | 初始化 | 评审元信息（文档路径、类型、开始时间） |
| 2 | `.review/parsed_doc.json` | 文档解析后 | 结构化文档（段落+句子索引） |
| 3 | `.review/r1/*.json` | Round 1完成 | 5个角色的独立评审结果 |
| 4 | `.review/convergence_log.json` | 每轮收敛检查后 | 收敛判定日志（JSON数组） |
| 5 | `.review/r2/*.json` | Round 2完成（如有） | 讨论轮结果 |
| 6 | `.review/calculated_scores.json` | 评分计算后 | 加权汇总分数+否决线 |
| 7 | `.review/producer_verdict.json` | 制作人完成后 | 裁决+改进建议 |
| 8 | `.review/report.md` | 报告生成后 | 最终Markdown评审报告 |
| 9 | `.review/errors.json` | 有错误时 | Agent调用失败记录 |

---

## 3. REST API 设计

### 3.1 基础信息

| 项目 | 值 |
|------|---|
| 基础路径 | `/api/reviews/current` |
| 协议 | HTTP (本地) |
| 数据格式 | JSON |
| 服务端口 | 8000 |

### 3.2 端点列表

#### GET /api/reviews/current/status

获取当前评审的实时状态。前端每 3 秒轮询此端点。

**响应 200:**

```json
{
  "phase": "reviewing",
  "currentRound": 1,
  "maxRounds": 4,
  "agentStatus": {
    "planner":    { "role": "planner",    "state": "completed", "annotationCount": 12, "commonScoreAvg": 5.2, "roleScoreAvg": 4.5, "summary": "..." },
    "programmer": { "role": "programmer", "state": "completed", "annotationCount": 10, "commonScoreAvg": 4.8, "roleScoreAvg": 3.5, "summary": "..." },
    "artist":     { "role": "artist",     "state": "running" },
    "tester":     { "role": "tester",     "state": "pending" },
    "operator":   { "role": "operator",   "state": "pending" }
  },
  "convergenceLog": [],
  "startTime": "2026-03-05T10:00:00",
  "lastUpdate": "2026-03-05T10:01:30"
}
```

**状态推断逻辑：**

```
.review/ 不存在              → 404
report.md 存在               → completed
producer_verdict.json 存在   → generating
calculated_scores.json 存在  → producing
parsed_doc.json 不存在       → parsing
r{N}/ 存在 + 部分角色完成    → reviewing
r{N}/ 所有角色完成           → converging (或 calculating)
```

#### GET /api/reviews/current

获取完整评审数据（包含所有轮次、评分、裁决）。

**响应 200:**

```json
{
  "docPath": "docs/联盟战争系统策划.md",
  "docType": "系统策划",
  "reviewTime": "2026-03-05T10:00:00",
  "totalRounds": 2,
  "parsedDoc": { "source": "...", "total_paragraphs": 30, "paragraphs": [...] },
  "scores": { "total_score": 43.2, "rating": "D", "veto_triggered": true, ... },
  "verdict": { "verdicts": [...], "improvement_priorities": {...}, ... },
  "rounds": [
    { "round": 1, "roles": { "planner": {...}, "programmer": {...}, ... } },
    { "round": 2, "roles": { ... } }
  ],
  "status": { "phase": "completed", ... }
}
```

#### GET /api/reviews/current/rounds/{round}

获取指定轮次的所有角色数据。

**参数：**
- `round` (int): 轮次编号

**响应 200:**

```json
{
  "round": 1,
  "roles": {
    "planner": { "role": "planner", "round": 1, "common_scores": {...}, ... },
    "programmer": { ... },
    "artist": { ... },
    "tester": { ... },
    "operator": { ... }
  }
}
```

#### GET /api/reviews/current/rounds/{round}/{role}

获取指定轮次指定角色的数据。

**参数：**
- `round` (int): 轮次编号
- `role` (string): 角色名 (planner/programmer/artist/tester/operator)

#### GET /api/reviews/current/document

获取原始文档内容。

**响应 200:**

```json
{
  "source": "docs/联盟战争系统策划.md",
  "content": "# 联盟战争系统策划文档\n..."
}
```

#### GET /api/reviews/current/report

获取生成的Markdown评审报告。

**响应 200:**

```json
{
  "content": "# 策划文档评审报告\n\n## 基本信息\n..."
}
```

#### GET /api/reviews/current/meta

获取评审元信息。

**响应 200:**

```json
{
  "doc_path": "docs/联盟战争系统策划.md",
  "doc_type": "系统策划",
  "start_time": "2026-03-05T10:00:00",
  "max_rounds": 4,
  "convergence_threshold": 0.5
}
```

---

## 4. 评审会话管理

### 4.1 单会话模型

当前采用单会话模型：一次只有一个活跃评审，数据存放在 `.review/` 目录。

- 启动新评审时，SKILL.md 会清空 `.review/` 目录
- Web后端始终读取 `.review/` 目录
- 评审完成后，`.review/` 保留供查阅

### 4.2 会话归档（可选扩展）

如需保留历史评审记录，可在Skill中添加归档步骤：

```
评审完成后，将 .review/ 重命名为 .reviews/{timestamp}_{doc_name}/
```

对应的API扩展：

```
GET /api/reviews              → 列出所有历史评审
GET /api/reviews/{id}         → 获取指定历史评审
GET /api/reviews/{id}/status  → 获取历史评审状态
```

当前版本不实现归档功能，预留接口设计。

---

## 5. 数据流转协议

### 5.1 Skill → 文件系统

Skill 通过以下方式写入数据：

| 写入方 | 方式 | 文件 |
|--------|------|------|
| 主Agent | Bash调用Python脚本 | `parsed_doc.json`, `calculated_scores.json`, `report.md` |
| 主Agent | Write工具 | `meta.json`, `convergence_log.json`, `errors.json` |
| 子Agent | Write工具 | `r{N}/{role}.json`, `producer_verdict.json` |

### 5.2 文件系统 → Web后端

Web后端通过 Python pathlib 直接读取 `.review/` 目录下的文件。

关键设计点：
- **无缓存**：每次API请求都重新读取文件，确保实时性
- **状态推断**：通过文件存在性检查推断评审阶段（见3.2节状态推断逻辑）
- **容错处理**：文件不存在或JSON格式错误时返回 null 或默认值

### 5.3 Web后端 → Web前端

前端通过 HTTP 轮询获取数据：

```
┌────────────┐                    ┌────────────┐
│  Web前端    │ ── GET /status ──→ │  Web后端    │
│            │ ← JSON ──────────│            │
│  (3s轮询)  │                    │  (读.review)│
│            │ ── GET /current ──→│            │
│            │ ← JSON ──────────│            │
└────────────┘                    └────────────┘
```

轮询策略：
- 评审进行中：每 3 秒轮询 `/status`
- 状态有变化时（phase/agentStatus 变化）：立即请求 `/current` 获取完整数据
- 评审完成后：停止轮询

### 5.4 数据一致性

由于 Skill 写文件和 Web 读文件是并发的，可能出现读到不完整文件的情况。

应对措施：
- 子Agent 使用 Write 工具写入完整JSON（原子性由Write工具保证）
- Python脚本输出文件时先写临时文件再重命名（atomic write）
- Web后端读取JSON时捕获解析异常，返回 null

---

## 6. 错误处理

### 6.1 Skill 层错误

| 错误场景 | 处理方式 |
|---------|---------|
| 文档路径不存在 | 输出错误信息，终止 |
| 文档解析失败 | 输出错误信息，终止 |
| 某个Agent调用失败 | 记录到 `errors.json`，其余Agent继续 |
| Agent输出JSON格式错误 | 重试一次，仍失败记录为缺失 |
| 所有Agent都失败 | 输出错误信息，终止 |
| Python脚本执行失败 | 输出错误信息和stderr，终止 |

### 6.2 Web后端层错误

| 错误场景 | HTTP状态码 | 说明 |
|---------|-----------|------|
| `.review/` 不存在 | 404 | 尚未启动评审 |
| 请求的轮次不存在 | 404 | 该轮评审尚未开始或不存在 |
| JSON文件解析失败 | 200 (null) | 返回默认值，不阻断 |
| 服务器内部错误 | 500 | 日志记录 |

### 6.3 errors.json 格式

```json
[
  {
    "timestamp": "2026-03-05T10:01:00",
    "round": 1,
    "role": "artist",
    "error_type": "agent_timeout",
    "message": "Agent调用超时，该角色不参与本轮评分"
  }
]
```

---

## 7. 配置项

### 7.1 Skill 配置

定义在 SKILL.md 中，由主Agent读取：

| 配置 | 默认值 | 说明 |
|------|--------|------|
| 最大轮数 | 4 | 含Round 1独立评审 |
| 收敛阈值 | 0.5 | 10分制下的最大评分变化 |
| Agent模型 | opus | 所有Agent统一使用opus |
| 工作目录 | `.review/` | 评审中间文件存放位置 |

### 7.2 Web后端配置

| 配置 | 默认值 | 说明 |
|------|--------|------|
| 端口 | 8000 | FastAPI服务端口 |
| REVIEW_DIR | `{项目根}/.review` | 评审数据目录 |
| CORS | `*` | 允许所有来源（本地开发） |

### 7.3 项目上下文配置

文件：`.claude/skills/review-doc/config/project-context.json`

定义项目基础信息和知识文件映射，详见 design/agent-team.md 第5.1.1节和第10节。

---

## 8. 与其他模块的关系

| 模块 | 关系 |
|------|------|
| agent-team.md | SKILL.md 的执行流程基于 agent-team 的架构设计 |
| scoring-theory.md | score_calculator.py 的权重矩阵来自打分理论 |
| annotation-system.md | 子Agent输出的批注格式遵循批注系统定义 |
| web-frontend.md | Web前端通过本文档定义的API获取数据 |
