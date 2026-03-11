# 批注系统与数据结构设计

> T-0031 设计产出 | 版本 v1.0 | 2026-03-05

---

## 1. 系统概述

批注系统负责将Agent的评审意见精确锚定到策划文档的原文位置，支持多角色、多轮次的结构化批注和讨论线程。

核心能力：
- **文档解析**：将Markdown文档解析为结构化的段落+句子索引
- **句子级锚定**：每条批注精确定位到文档中的某个段落、某个句子
- **多轮讨论**：支持对批注的赞同、反驳、补充，形成讨论线程
- **评分关联**：每条批注关联到具体评分维度，标注对评分的影响值

---

## 2. 文档解析

### 2.1 解析目标

将Markdown策划文档转换为结构化的JSON索引，为Agent提供段落和句子的精确坐标系统。

### 2.2 段落分割规则

| 元素类型 | 分割规则 | type 值 |
|---------|---------|---------|
| 标题 | `#{1,6} ` 开头的行，独立成段 | `heading` |
| 普通文本 | 空行分隔的连续文本块 | `text` |
| 列表 | 以 `-/*` 或 `1.` 开头的连续行 | `list` |
| 表格 | 以 `|` 开头的连续行 | `table` |

### 2.3 句子分割规则

在每个段落内部，按中英文句号、感叹号、问号（`。！？.!?`）进行句子分割。

局限性说明：
- 当前方案无法精确处理表格、代码块内的句子边界
- 数字中的小数点（如 `3.14`）可能被误判为句子分隔符
- 后续可引入更复杂的NLP分句策略

### 2.4 解析输出格式

脚本：`.claude/skills/review-doc/scripts/doc_parser.py`

输入：
```bash
python doc_parser.py <文档路径> --output <输出路径>
```

输出 JSON 结构：

```json
{
  "source": "path/to/document.md",
  "total_paragraphs": 42,
  "paragraphs": [
    {
      "index": 0,
      "type": "heading",
      "heading_level": 1,
      "content": "# 联盟战争系统策划文档",
      "sentences": ["# 联盟战争系统策划文档"],
      "sentence_count": 1
    },
    {
      "index": 1,
      "type": "text",
      "heading_level": 0,
      "content": "联盟战争是一个50v50的大规模PvP玩法。玩家需要联盟等级达到5级才能参与。",
      "sentences": [
        "联盟战争是一个50v50的大规模PvP玩法。",
        "玩家需要联盟等级达到5级才能参与。"
      ],
      "sentence_count": 2
    }
  ]
}
```

### 2.5 坐标系统

文档中的任意句子可通过二维坐标 `(paragraph_index, sentence_index)` 唯一定位：

- `paragraph_index`：段落在文档中的序号（从0开始）
- `sentence_index`：句子在段落中的序号（从0开始）

Agent在批注时使用此坐标系统，同时附带 `original_text` 字段用于人类可读的交叉验证。

---

## 3. 批注数据模型

### 3.1 单条批注

```json
{
  "id": "planner-R1-001",
  "paragraph_index": 3,
  "sentence_index": 2,
  "original_text": "战斗系统采用帧同步方案",
  "type": "concern",
  "content": "帧同步对网络质量要求高，建议补充弱网降级方案",
  "suggestion": "建议增加状态同步降级方案：当检测到丢包率>5%时自动切换为状态同步模式，并在文档中补充弱网环境下的具体处理流程",
  "dimension": "feasibility",
  "score_impact": -1.5
}
```

#### 字段说明

| 字段 | 类型 | 必填 | 说明 |
|------|------|------|------|
| `id` | string | 是 | 全局唯一标识，格式：`{role}-R{round}-{序号}` |
| `paragraph_index` | int | 是 | 段落序号，对应 parsed_doc.json 中的 index |
| `sentence_index` | int | 是 | 句子序号，段落内从0开始 |
| `original_text` | string | 是 | 被批注的原文句子，用于人类阅读和校验 |
| `type` | string | 是 | 批注类型，见 3.2 |
| `content` | string | 是 | 批注内容，Agent的评审意见 |
| `suggestion` | string | 是 | 修改建议，针对该批注给出具体可操作的改进方向（type为approval时可为空） |
| `dimension` | string | 是 | 关联的评分维度（通用维度或角色专属维度） |
| `score_impact` | float | 是 | 对该维度评分的影响值（正数为加分，负数为扣分） |

### 3.2 批注类型

| type | 含义 | 典型 score_impact |
|------|------|------------------|
| `concern` | 问题/担忧 — 识别出设计中的风险或缺陷 | -0.5 ~ -2.0 |
| `suggestion` | 改进建议 — 提出优化方向 | -0.5 ~ -1.0 |
| `question` | 疑问 — 需要策划澄清的问题 | -0.5 ~ 0 |
| `approval` | 肯定 — 设计优秀的部分 | +0.5 ~ +2.0 |

### 3.3 批注 ID 规范

格式：`{role}-R{round}-{三位序号}`

示例：
- `planner-R1-001`：策划Agent第1轮的第1条批注
- `programmer-R2-003`：程序Agent第2轮的第3条批注

ID 在整个评审过程中全局唯一，用于讨论轮中的引用和回复。

---

## 4. 讨论线程模型

### 4.1 回复（Reply）

讨论轮中，Agent可对其他角色的批注进行回复：

```json
{
  "target_id": "programmer-R1-003",
  "type": "agree",
  "content": "认同程序同学指出的性能风险，帧同步方案确实需要降级策略"
}
```

#### 字段说明

| 字段 | 类型 | 说明 |
|------|------|------|
| `target_id` | string | 被回复的批注ID |
| `type` | string | `agree`（赞同）/ `disagree`（反驳）/ `supplement`（补充） |
| `content` | string | 回复内容，反驳时必须附论据 |

### 4.2 评分修正（Score Revision）

讨论后Agent可修正评分，需记录修正记录：

```json
{
  "dimension": "risk_control",
  "old_score": 5,
  "new_score": 6,
  "reason": "程序同学提出的弱网降级方案补充后，风险可控性提升"
}
```

### 4.3 讨论线程构建

讨论线程通过 `target_id` 形成引用关系：

```
planner-R1-003: [concern] 帧同步方案在弱网下不可行
  └─ programmer-R1-005: [agree] 帧同步100客户端几乎不可能
  └─ artist-R2-001: [agree] 帧同步的确定性渲染对美术也是挑战
  └─ planner-R2-002: [supplement] 补充：可参考状态同步+快照插值方案
```

前端/报告可据此构建树形讨论视图。

---

## 5. 单轮评审输出格式

每个Agent每轮输出一个JSON文件，存放于 `.review/r{N}/{role}.json`。

### 5.1 Round 1（独立评审）

```json
{
  "role": "planner",
  "round": 1,
  "common_scores": {
    "completeness":      { "score": 7, "evidence": "...", "suggestion": "" },
    "feasibility":       { "score": 8, "evidence": "...", "suggestion": "" },
    "clarity":           { "score": 6, "evidence": "...", "suggestion": "..." },
    "risk_control":      { "score": 5, "evidence": "...", "suggestion": "..." },
    "player_experience": { "score": 7, "evidence": "...", "suggestion": "" },
    "complexity":        { "score": 8, "evidence": "...", "suggestion": "" },
    "maintainability":   { "score": 7, "evidence": "...", "suggestion": "" },
    "project_fit":       { "score": 8, "evidence": "...", "suggestion": "" }
  },
  "role_scores": {
    "system_interconnection": { "score": 6, "evidence": "...", "suggestion": "..." },
    "value_reasonableness":   { "score": 7, "evidence": "...", "suggestion": "" },
    "fun_core":               { "score": 8, "evidence": "...", "suggestion": "" },
    "interaction_design":     { "score": 7, "evidence": "...", "suggestion": "" }
  },
  "annotations": [
    {
      "id": "planner-R1-001",
      "paragraph_index": 3,
      "sentence_index": 2,
      "original_text": "战斗系统采用帧同步方案",
      "type": "concern",
      "content": "帧同步对弱网环境极不友好...",
      "suggestion": "补充弱网降级方案，明确丢包阈值和降级后的同步策略",
      "dimension": "feasibility",
      "score_impact": -1.5
    }
  ],
  "replies": [],
  "score_revisions": [],
  "summary": "一句话总评"
}
```

### 5.2 Round 2+（讨论轮）

讨论轮的JSON结构与Round 1相同，但 `replies` 和 `score_revisions` 会有内容：

```json
{
  "role": "planner",
  "round": 2,
  "common_scores": { "...（本轮最终评分，已含修正）" },
  "role_scores": { "..." },
  "annotations": [
    { "id": "planner-R2-001", "...": "本轮新发现的批注" }
  ],
  "replies": [
    {
      "target_id": "programmer-R1-003",
      "type": "agree",
      "content": "认同程序指出的帧同步风险"
    },
    {
      "target_id": "artist-R1-002",
      "type": "disagree",
      "content": "文档第7段已提供3张风格参考图"
    }
  ],
  "score_revisions": [
    {
      "dimension": "risk_control",
      "old_score": 5,
      "new_score": 6,
      "reason": "讨论后风险可控性评估提升"
    }
  ],
  "summary": "经过讨论，上调风险控制评分..."
}
```

### 5.3 评分字段说明

每个维度的评分包含三个子字段：

| 字段 | 类型 | 说明 |
|------|------|------|
| `score` | int | 1-10 分，按锚定标尺打分 |
| `evidence` | string | 评分依据，引用文档中的具体内容作为论据 |
| `suggestion` | string | 改进建议，score ≤ 7 时建议填写 |

---

## 6. 各角色专属维度 Key 映射

不同角色的 `role_scores` 使用不同的维度 Key：

| 角色 | role_scores 的 Key |
|------|-------------------|
| planner | `system_interconnection`, `value_reasonableness`, `fun_core`, `interaction_design` |
| programmer | `tech_clarity`, `process_clarity`, `performance`, `exception_handling` |
| artist | `art_requirement_clarity`, `resource_controllability`, `visual_experience`, `style_consistency`, `interaction_design`, `reference_completeness` |
| tester | `testability`, `boundary_coverage`, `side_effects`, `automation_friendliness` |
| operator | `operability`, `data_tracking`, `monetization` |

---

## 7. 制作人输出格式

制作人Agent不打分，输出裁决和改进建议：

```json
{
  "role": "producer",
  "verdicts": [
    {
      "dispute": "帧同步方案可行性",
      "agents_involved": ["programmer", "planner"],
      "views": {
        "programmer": "帧同步对弱网不友好，风险高",
        "planner": "已有降级方案"
      },
      "verdict": "采纳程序意见，扣分保留但幅度减半",
      "reason": "降级方案存在但描述不够具体"
    }
  ],
  "score_adjustments": {
    "feasibility": { "adjustment": 0, "reason": "维持原分" },
    "risk_control": { "adjustment": -0.5, "reason": "降级方案需更具体" }
  },
  "final_comments": "总结性评价",
  "improvement_priorities": {
    "must_fix": ["必须修改项1", "必须修改项2"],
    "should_fix": ["强烈建议项1"],
    "optional": ["可选优化项1"]
  }
}
```

---

## 8. 存储方案

### 8.1 文件系统存储

当前采用纯文件系统存储，所有数据以JSON文件形式保存在 `.review/` 目录下：

```
.review/
├── parsed_doc.json            # 解析后的文档结构索引
├── r1/                        # Round 1 各角色评审结果
│   ├── planner.json
│   ├── programmer.json
│   ├── artist.json
│   ├── tester.json
│   └── operator.json
├── r2/                        # Round 2 讨论轮结果（如有）
│   └── ...
├── convergence_log.json       # 收敛判定日志（各轮追加）
├── calculated_scores.json     # 加权计算后的最终分数
├── producer_verdict.json      # 制作人裁决
└── report.md                  # 生成的Markdown报告
```

### 8.2 设计考量

| 考量点 | 决策 | 理由 |
|--------|------|------|
| 存储介质 | 文件系统 | 无需数据库，Skill运行环境即本地文件系统 |
| 文件格式 | JSON | Agent可直接通过Write工具输出，Python脚本可直接解析 |
| 编码 | UTF-8 | 确保中文内容正确存储 |
| 目录隔离 | 按轮次分目录 | 支持多轮评审的数据隔离，便于对比 |
| 生命周期 | 评审完成后保留 | 用户可回溯查看中间过程 |

### 8.3 未来扩展

如果引入Web前端，需要将文件存储迁移到数据库：

- 评审会话表（session）：评审ID、文档路径、文档类型、状态、创建时间
- 评审结果表（review_result）：会话ID、角色、轮次、评分JSON、批注JSON
- 可使用SQLite作为轻量级方案，保持部署简单

---

## 9. 批注聚合与展示

### 9.1 按文档位置聚合

报告生成时，所有批注按 `(paragraph_index, sentence_index)` 排序聚合，使读者能按文档顺序阅读批注：

```
文档第3段第2句："战斗系统采用帧同步方案"
  ├─ [问题] 程序 R1: 帧同步对弱网环境极不友好...
  ├─ [问题] 策划 R1: 帧同步方案与弱网需求矛盾...
  └─ [肯定] 测试 R1: 同步方案选择有明确声明，便于测试方案设计
```

### 9.2 按维度聚合

评分报告中，按维度聚合相关批注，展示该维度得分的论据来源：

```
可行性 (加权分: 4.2)
  ├─ programmer-R1-001: 帧同步100客户端几乎不可能 (impact: -2.0)
  ├─ planner-R1-002: 5周排期严重不足 (impact: -1.5)
  └─ tester-R1-005: 帧同步的自动化测试极困难 (impact: -1.0)
```

### 9.3 争议提取

当同一锚点存在 `agree` 和 `disagree` 类型的回复时，标记为争议点，供制作人裁决：

提取规则：
1. 扫描所有 `replies`，找到同一 `target_id` 下同时存在 `agree` 和 `disagree` 的情况
2. 或者同一锚点位置，不同角色给出方向相反的批注（一个 `concern`，一个 `approval`）
3. 将争议点列表传递给制作人Agent

---

## 10. 与其他模块的接口

### 10.1 → doc_parser.py（文档解析）

输入：Markdown文件路径
输出：`parsed_doc.json`（段落+句子索引）
调用方：Skill主Agent在初始化阶段通过Bash调用

### 10.2 → Agent 评审

Agent收到 `parsed_doc.json` 作为文档结构索引，在批注中使用 `paragraph_index` 和 `sentence_index` 进行锚定。

### 10.3 → score_calculator.py（评分计算）

从最后一轮的 `r{N}/*.json` 中读取 `common_scores` 和 `role_scores`，忽略 `annotations` 字段（批注仅作为论据展示，不参与分数计算）。

### 10.4 → report_generator.py（报告生成）

从所有轮次的 `r{N}/*.json` 中读取 `annotations`，按文档位置排序后输出到报告的"批注汇总"章节。

### 10.5 → Web 前端（T-0032）

前端需要：
- 读取 `parsed_doc.json` 渲染文档原文
- 读取各轮 `r{N}/*.json` 中的 `annotations`，在对应句子上叠加批注标记
- 按 `target_id` 构建讨论线程视图
- 按角色颜色区分批注来源

---

## 11. 数据校验规则

### 11.1 Agent 输出校验

Python脚本在读取Agent输出的JSON时，应做以下校验：

| 校验项 | 规则 | 容错处理 |
|--------|------|---------|
| JSON格式 | 必须是合法JSON | 提示Agent重新写入，最多重试1次 |
| role字段 | 必须与文件名一致 | 以文件名为准 |
| round字段 | 必须与当前轮次一致 | 以当前轮次为准 |
| score范围 | 1-10 整数 | 超出范围则截断到 [1, 10] |
| paragraph_index | 不超过文档段落总数 | 超出则标记为无效批注 |
| id格式 | `{role}-R{round}-{序号}` | 不合规则自动修正 |

### 11.2 已知问题

- Agent偶尔在JSON字符串值中使用中文引号（如 `"战神"`），导致JSON解析失败
- 解决方案：在JSON解析前进行预处理，替换中文引号为普通引号
