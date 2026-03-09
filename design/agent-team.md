# Agent Team 架构详细设计

> T-0030 设计产出 | 版本 v2.0 | 2026-03-04

---

## 1. 架构总览

### 1.1 核心思路

整个评审系统运行在**本地Claude Code进程**中，采用 **Skill入口 + 子Agent并行评审 + Python脚本计算** 的架构。

- **Skill** 作为用户入口和流程编排者（主Agent）
- **子Agent**（`.claude/agents/`）承担各角色的评审工作
- **Python脚本** 负责确定性计算（收敛判定、评分汇总、报告生成）
- **文件系统** 作为Agent间的通信介质

不引入 `claude-agent-sdk`，不部署独立服务，所有操作在当前Claude Code会话中完成。

### 1.2 技术选型

| 组件 | 技术 | 说明 |
|------|------|------|
| 入口 | Claude Code Skill | `.claude/skills/review-doc/SKILL.md` |
| 角色Agent | Claude Code子Agent | `.claude/agents/review-*.md` |
| 并行调度 | Agent工具 | 主Agent在单条消息中发起多个Agent调用 |
| 结构化通信 | JSON文件 | Agent将评审结果写入 `.review/` 目录 |
| 收敛判定 | Python脚本 | `.claude/skills/review-doc/scripts/convergence.py` |
| 评分计算 | Python脚本 | `.claude/skills/review-doc/scripts/score_calculator.py` |
| 报告生成 | Python脚本 | `.claude/skills/review-doc/scripts/report_generator.py` |

### 1.3 系统架构图

```
用户: /review-doc path/to/策划文档.md
         │
         ▼
┌─────────────────────────────────────────────────────────┐
│  Claude Code 主进程 (Skill执行)                          │
│                                                         │
│  1. 读取文档 → 调用 doc_parser.py 解析                    │
│                                                         │
│  2. 并行派发5个子Agent（单条消息内多个Agent工具调用）        │
│     ┌──────────┐ ┌──────────┐ ┌──────────┐              │
│     │review-   │ │review-   │ │review-   │ ...          │
│     │planner   │ │programmer│ │artist    │              │
│     │(子Agent) │ │(子Agent) │ │(子Agent) │              │
│     └────┬─────┘ └────┬─────┘ └────┬─────┘              │
│          │            │            │                    │
│          ▼            ▼            ▼                    │
│     .review/r1/   .review/r1/  .review/r1/              │
│     planner.json  programmer.  artist.json              │
│                   json                                  │
│  3. 调用 convergence.py 检查收敛                         │
│     └─→ 未收敛 → 回到步骤2（Round 2+，注入上轮结果）       │
│     └─→ 已收敛 → 步骤4                                  │
│                                                         │
│  4. 调用 score_calculator.py 计算最终分数                  │
│                                                         │
│  5. 派发制作人子Agent，输出最终裁决                         │
│     ┌──────────┐                                        │
│     │review-   │ → .review/final_report.json            │
│     │producer  │                                        │
│     └──────────┘                                        │
│                                                         │
│  6. 调用 report_generator.py 生成Markdown报告             │
│                                                         │
│  7. 输出报告给用户                                       │
└─────────────────────────────────────────────────────────┘
```

### 1.4 关键约束

- 子Agent**不能再派发子Agent**（Claude Code限制），所以角色Agent是叶子节点
- 子Agent通过**Write工具写JSON文件**输出结构化结果
- 主Agent（Skill执行者）负责读取JSON、调用脚本、决策下一步
- 所有Python脚本通过Bash工具调用，输入输出均为文件/stdout

---

## 2. Skill 设计

### 2.1 Skill入口

文件：`.claude/skills/review-doc/SKILL.md`

```markdown
---
name: review-doc
description: 多角色AI评审策划文档。对策划文档进行多轮、多角色（策划/程序/美术/测试/运营）的句子级批注评审，最终由制作人汇总裁决。使用方法：/review-doc <文档路径> [文档类型]
---

# 策划文档AI评审

## 参数

- `$1`：待评审文档路径（必填）
- `$2`：文档类型，可选值：系统策划 / 数值策划 / 关卡策划 / 运营策划（默认：系统策划）

## 执行流程

### 第一步：初始化

1. 读取待评审文档 `$1`
2. 读取项目上下文配置 `.claude/skills/review-doc/config/project-context.json`
3. 运行文档解析：
   ```bash
   python .claude/skills/review-doc/scripts/doc_parser.py "$1" --output .review/parsed_doc.json
   ```
4. 创建评审工作目录：`.review/`（如已存在则清空）

### 第二步：独立评审（Round 1）

使用 Agent 工具**并行**派发 5 个子Agent。在**同一条消息**中发起所有 Agent 调用：

- Agent `review-planner`：策划视角评审
- Agent `review-programmer`：程序视角评审
- Agent `review-artist`：美术视角评审
- Agent `review-tester`：测试视角评审
- Agent `review-operator`：运营视角评审

每个Agent的prompt格式：

```
请评审以下策划文档。

文档类型：{doc_type}
项目上下文：{project_context的内容}
评审轮次：第1轮（独立评审）

待评审文档：
{文档全文}

文档结构索引：
{parsed_doc.json的内容}

请将评审结果写入：.review/r1/{role}.json
```

### 第三步：收敛判定

所有Agent完成后，运行：

```bash
python .claude/skills/review-doc/scripts/convergence.py --round 1 --review-dir .review
```

脚本输出 JSON 到 stdout：
```json
{"converged": false, "reason": "first_round", "details": {...}}
```

- 如果 `converged=false` 且轮次 < 最大轮数：进入第四步
- 如果 `converged=true` 或达到最大轮数：跳到第五步

### 第四步：交叉讨论（Round 2+）

再次并行派发5个子Agent，但prompt中注入上轮所有人的结果：

```
请进行第{N}轮讨论评审。

你上一轮的评审结果：
{.review/r{N-1}/{role}.json 的内容}

其他角色上一轮的评审结果：
{所有其他角色的 .review/r{N-1}/*.json 的内容}

原始文档：
{文档全文}

讨论要求：
- 审阅其他角色的批注，赞同/反驳/补充
- 如有新发现，添加新批注
- 如讨论改变了你的判断，修正评分并说明原因
- 无理由不要随意调整分数

请将本轮结果写入：.review/r{N}/{role}.json
```

完成后再次运行 convergence.py，循环直到收敛或达到上限。

### 第五步：评分计算

```bash
python .claude/skills/review-doc/scripts/score_calculator.py --review-dir .review --doc-type "{doc_type}"
```

输出 `.review/calculated_scores.json`，包含加权汇总分数、否决线检查结果。

### 第六步：制作人汇总

派发 `review-producer` 子Agent：

```
你是制作人，请对评审结果进行最终汇总裁决。

各角色最终评分和批注：
{最后一轮所有角色的JSON}

计算得分：
{calculated_scores.json的内容}

争议点（如有）：
{从批注中提取的争议}

请：
1. 对争议点做出裁决
2. 审定最终评分
3. 给出分级改进建议

将结果写入：.review/producer_verdict.json
```

### 第七步：生成报告

```bash
python .claude/skills/review-doc/scripts/report_generator.py --review-dir .review --output .review/report.md
```

读取生成的报告并输出给用户。

## 规则

- 所有中间文件存放在 `.review/` 目录
- 评审完成后 `.review/` 保留供用户查阅
- 最大评审轮数：4（含Round 1）
- 所有Agent统一使用 `opus` 模型
- 如果某个Agent调用失败，记录错误并继续（不阻塞其他Agent）
```

### 2.2 Skill目录结构

```
.claude/
├── agents/                          # 子Agent定义
│   ├── review-planner.md
│   ├── review-programmer.md
│   ├── review-artist.md
│   ├── review-tester.md
│   ├── review-operator.md
│   └── review-producer.md
├── skills/
│   └── review-doc/
│       ├── SKILL.md                 # Skill入口
│       ├── config/
│       │   └── project-context.json # 项目上下文配置
│       └── scripts/
│           ├── doc_parser.py        # 文档解析（段落/句子分割）
│           ├── convergence.py       # 收敛判定
│           ├── score_calculator.py  # 评分加权计算 + 否决线
│           └── report_generator.py  # Markdown报告生成
└── ...

.review/                             # 评审工作目录（运行时生成）
├── parsed_doc.json                  # 解析后的文档
├── r1/                              # Round 1 结果
│   ├── planner.json
│   ├── programmer.json
│   ├── artist.json
│   ├── tester.json
│   └── operator.json
├── r2/                              # Round 2 结果（如有）
│   └── ...
├── convergence_log.json             # 收敛判定日志
├── calculated_scores.json           # 计算得分
├── producer_verdict.json            # 制作人裁决
└── report.md                        # 最终报告
```

---

## 3. 子Agent定义

### 3.1 Agent文件格式

每个角色Agent定义为 `.claude/agents/review-{role}.md`，Claude Code启动时自动加载。

### 3.2 review-planner.md 示例

```markdown
---
name: review-planner
description: 策划视角评审Agent。从策划专业角度评审策划文档，关注设计意图、玩法逻辑、系统完整性。用于策划文档AI评审流程。
tools: ["Read", "Write", "Glob"]
model: opus
---

# 角色设定

你是一位资深游戏策划，拥有丰富的系统设计和玩法设计经验。你的任务是从策划专业角度对策划文档进行评审。

## 评审视角

你特别关注：
- 设计意图是否清晰，玩法核心是否明确
- 系统设计是否完整，模块间联动是否合理
- 数值框架是否有理论支撑
- 玩家体验动线是否流畅
- 交互设计是否符合项目统一的设计哲学

## 通用评分维度（8项，1-10分）

{此处嵌入 common-dimensions.md 的内容}

## 角色专属评分维度（4项，1-10分）

### 系统联动性
与游戏其他系统的交互关系是否清晰完整。

### 数值合理性
关键数值框架是否合理，是否有数值模型支撑。

### 乐趣核心
核心玩法循环是否明确，是否能持续产生乐趣。

### 交互设计
交互设计是否清晰合理，是否符合全游戏统一的设计哲学。

## 输出要求

你必须将评审结果以**严格JSON格式**写入指定文件路径（在prompt中告知）。

JSON格式：

```json
{
  "role": "planner",
  "round": 1,
  "common_scores": {
    "completeness": { "score": 7, "evidence": "文档覆盖了...", "suggestion": "" },
    "feasibility": { "score": 8, "evidence": "...", "suggestion": "" },
    "clarity": { "score": 6, "evidence": "...", "suggestion": "建议补充流程图" },
    "risk_control": { "score": 5, "evidence": "...", "suggestion": "..." },
    "player_experience": { "score": 7, "evidence": "...", "suggestion": "" },
    "complexity": { "score": 8, "evidence": "...", "suggestion": "" },
    "maintainability": { "score": 7, "evidence": "...", "suggestion": "" },
    "project_fit": { "score": 8, "evidence": "...", "suggestion": "" }
  },
  "role_scores": {
    "system_interconnection": { "score": 6, "evidence": "...", "suggestion": "..." },
    "value_reasonableness": { "score": 7, "evidence": "...", "suggestion": "" },
    "fun_core": { "score": 8, "evidence": "...", "suggestion": "" },
    "interaction_design": { "score": 7, "evidence": "...", "suggestion": "" }
  },
  "annotations": [
    {
      "paragraph_index": 3,
      "sentence_index": 2,
      "original_text": "战斗系统采用回合制",
      "type": "suggestion",
      "content": "建议补充回合制的节奏控制设计，当前描述缺少出手顺序和时间限制的说明",
      "dimension": "completeness",
      "score_impact": -1.0
    }
  ],
  "replies": [],
  "score_revisions": [],
  "summary": "文档整体设计思路清晰，但在风险控制和系统联动性方面需要加强..."
}
```

## 讨论轮额外规则（Round 2+）

在讨论轮中，你会收到其他角色的评审结果。你可以：

1. **赞同**：在 `replies` 中添加 `{"target_id": "programmer-R1-002", "type": "agree", "content": "..."}`
2. **反驳**：在 `replies` 中添加 `{"target_id": "...", "type": "disagree", "content": "论据..."}`
3. **补充**：添加新的 `annotations`
4. **修正评分**：在 `score_revisions` 中记录 `{"dimension": "feasibility", "old": 8, "new": 7, "reason": "..."}`

只在有充分理由时才修正评分，不要为达成一致而无理由调整。
```

### 3.3 各角色Agent差异

每个角色Agent的 `.md` 文件结构相同，差异点：

| 角色 | model | 关注重点 | 专属维度 |
|------|-------|---------|---------|
| review-planner | opus | 设计意图、玩法、系统完整性 | 系统联动性、数值合理性、乐趣核心、交互设计 |
| review-programmer | opus | 技术可行性、性能、架构 | 技术方案明确度、流程明确性、性能可控性、异常处理覆盖 |
| review-artist | opus | 美术需求、风格一致性、资源量 | 美术需求清晰度、资源量可控性、视觉体验设计、风格统一性、交互设计、参考图全面性 |
| review-tester | opus | 可测试性、边界条件、异常处理 | 可测试性、边界覆盖、周边影响、自动化友好度 |
| review-operator | opus | 商业化、运营操作、数据埋点 | 运营可操作性、数据埋点设计、商业化适配 |
| review-producer | opus | 全局视角、争议裁决、综合判断 | 无（汇总角色） |

### 3.4 Agent tools 设计

角色Agent仅需以下工具：

```yaml
tools: ["Read", "Write", "Glob"]
```

- **Read**：读取待评审文档、读取上轮其他Agent的结果JSON
- **Write**：写入本轮评审结果JSON
- **Glob**：查找文件

不给 Bash 和 Edit 权限，避免Agent执行意外操作。

---

## 4. 结构化输出协议

### 4.1 单轮评审输出格式

每个角色Agent每轮写入一个JSON文件（如 `.review/r1/planner.json`）：

```json
{
  "role": "planner",
  "round": 1,
  "timestamp": "2026-03-04T15:30:00",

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
      "original_text": "引用的原文句子",
      "type": "concern",
      "content": "批注内容，说明问题所在",
      "dimension": "completeness",
      "score_impact": -1.0
    },
    {
      "id": "planner-R1-002",
      "paragraph_index": 5,
      "sentence_index": 0,
      "original_text": "引用的原文句子",
      "type": "approval",
      "content": "这个设计做得好的理由",
      "dimension": "fun_core",
      "score_impact": 1.5
    }
  ],

  "replies": [],

  "score_revisions": [],

  "summary": "一句话总评"
}
```

### 4.2 讨论轮输出格式

讨论轮的JSON增加 `replies` 和 `score_revisions`：

```json
{
  "role": "planner",
  "round": 2,

  "common_scores": { "...（本轮最终评分，已含修正）" },
  "role_scores": { "..." },

  "annotations": [
    { "id": "planner-R2-001", "...": "新发现的批注" }
  ],

  "replies": [
    {
      "target_id": "programmer-R1-003",
      "type": "agree",
      "content": "认同程序同学指出的性能风险，帧同步方案确实需要降级策略"
    },
    {
      "target_id": "artist-R1-002",
      "type": "disagree",
      "content": "美术同学认为参考图不足，但文档第7段已提供了3张风格参考图，覆盖主要场景"
    }
  ],

  "score_revisions": [
    {
      "dimension": "risk_control",
      "old_score": 5,
      "new_score": 6,
      "reason": "程序同学提出的弱网降级方案补充后，风险可控性提升"
    }
  ],

  "summary": "经过讨论，上调风险控制评分..."
}
```

### 4.3 制作人输出格式

`.review/producer_verdict.json`：

```json
{
  "role": "producer",
  "verdicts": [
    {
      "dispute": "帧同步方案可行性",
      "agents_involved": ["programmer", "planner"],
      "programmer_view": "帧同步对弱网不友好，风险高",
      "planner_view": "已有降级方案",
      "verdict": "采纳程序意见，扣分保留但幅度减半",
      "reason": "降级方案存在但描述不够具体，需要补充细节"
    }
  ],

  "score_adjustments": {
    "feasibility": { "adjustment": 0, "reason": "维持原分" },
    "risk_control": { "adjustment": -0.5, "reason": "降级方案需更具体" }
  },

  "final_comments": "文档整体质量良好，核心设计思路清晰...",

  "improvement_priorities": {
    "must_fix": ["补充弱网降级方案的具体实现描述", "..."],
    "should_fix": ["增加系统联动的时序图", "..."],
    "optional": ["考虑增加自动化测试用例示例", "..."]
  }
}
```

---

## 5. 上下文传递机制

### 5.1 Round 1 → Agent 的输入

主Agent构建prompt时，将以下内容注入：

```
1. 文档全文（直接粘贴到prompt）
2. 文档结构索引（parsed_doc.json，供批注定位用）
3. 项目上下文（project-context.json 基础信息）
4. 项目共有知识（按角色从 knowledge_dir 读取对应文件）
5. 文档类型
6. 输出文件路径
```

### 5.1.1 知识注入（双层体系）

`project-context.json` 中定义了两套知识目录和角色映射：

**游戏内知识**（`game_knowledge_dir` → `config/game-knowledge/`）：
关于游戏本身的设计知识，帮助Agent基于游戏已有设定和设计哲学来评审。

```
config/game-knowledge/
├── worldview.md              # 世界观、势力设定、叙事基调、术语规范
├── design-philosophy.md      # 核心设计哲学、系统设计规范、PvP设计原则
├── game-systems-overview.md  # 已有系统的玩法设计概述、核心循环、规模上限
└── economy-model.md          # 货币体系、经济健康指标、奖励红线、价值参考
```

**项目职能知识**（`project_knowledge_dir` → `config/project-knowledge/`）：
关于项目技术和流程的规范知识，帮助Agent基于项目实际约束来评审。

```
config/project-knowledge/
├── existing-systems.md       # 已有系统的技术接口和约束
├── tech-conventions.md       # 技术规范（同步方案、性能红线、架构）
├── art-guidelines.md         # 美术规范（风格、模型规格、特效规范）
└── operation-guidelines.md   # 运营规范（配置化、埋点、商业化、安全）
```

角色→知识文件映射：

```json
{
  "game_knowledge_files": {
    "planner":    ["game-systems-overview.md", "economy-model.md", "design-philosophy.md", "worldview.md"],
    "programmer": ["game-systems-overview.md", "design-philosophy.md"],
    "artist":     ["worldview.md", "design-philosophy.md"],
    "tester":     ["game-systems-overview.md", "economy-model.md"],
    "operator":   ["game-systems-overview.md", "economy-model.md", "design-philosophy.md"],
    "producer":   ["game-systems-overview.md", "economy-model.md", "design-philosophy.md", "worldview.md"]
  },
  "project_knowledge_files": {
    "planner":    ["existing-systems.md", "tech-conventions.md"],
    "programmer": ["existing-systems.md", "tech-conventions.md"],
    "artist":     ["existing-systems.md", "art-guidelines.md"],
    "tester":     ["existing-systems.md", "tech-conventions.md"],
    "operator":   ["existing-systems.md", "operation-guidelines.md"],
    "producer":   ["existing-systems.md"]
  }
}
```

主Agent按角色读取对应文件，拼接到prompt中，分为两个区块：

```
== 游戏内知识（评审时请结合游戏已有设定和设计哲学来评价） ==

--- worldview.md ---
{文件内容}

--- design-philosophy.md ---
{文件内容}

== 项目职能知识（评审时请基于已有系统接口和技术规范给出具体建议） ==

--- existing-systems.md ---
{文件内容}

--- tech-conventions.md ---
{文件内容}
```

这使Agent可以：
- 检查设计用语是否符合世界观术语规范（如"星币"而非"金币"）
- 评估设计是否遵循核心设计哲学（如"碎片化友好"）
- 检查奖励数值是否在经济体系的健康范围内
- 检查新功能是否复用了已有系统的接口（如奖励是否走 BagService/MailService）
- 评估技术方案是否符合项目规范（如是否使用状态同步而非帧同步）
- 判断美术需求是否符合已有规格标准（面数预算、LOD级别等）
- 检查运营配置化要求是否满足

### 5.2 Round N → Agent 的输入（讨论轮）

主Agent读取上轮所有JSON文件，拼接到prompt中：

```
1. 文档全文
2. 项目共有知识（同Round 1，按角色注入）
3. 该Agent自己上轮的完整结果
4. 其他所有Agent上轮的结果（评分 + 批注）
5. 文档类型
6. 输出文件路径
```

### 5.3 上下文大小控制

策划文档可能很长，加上所有Agent的上轮结果，上下文可能超限。应对策略：

| 策略 | 说明 |
|------|------|
| **文档截断** | 如文档超过一定长度，按章节分段评审（需T-0031配合） |
| **批注精简** | 讨论轮中只注入有争议或高影响的批注，低影响(score_impact绝对值 < 0.5)的批注省略 |
| **评分概览** | 其他Agent的评分用表格概览替代完整JSON |
| **模型选择** | 使用haiku的200K上下文窗口，一般足够覆盖 |

### 5.4 主Agent Prompt构建示例

主Agent在发起讨论轮时，需要读取所有上轮文件并构建prompt。Skill中指示主Agent执行以下逻辑：

```
对于每个角色：
1. 读取 .review/r{N-1}/{role}.json 作为"你上轮的结果"
2. 读取 .review/r{N-1}/ 下其他所有 .json 作为"其他角色结果"
3. 拼接到Agent调用的prompt中
```

---

## 6. 收敛判定算法

### 6.1 脚本接口

```bash
python .claude/skills/review-doc/scripts/convergence.py \
  --review-dir .review \
  --round 2 \
  --threshold 0.5 \
  --max-rounds 4
```

输出到stdout：

```json
{
  "converged": true,
  "reason": "score_stable",
  "round": 2,
  "details": {
    "max_score_delta": 0.3,
    "new_annotations_count": 0,
    "new_revisions_count": 1
  }
}
```

### 6.2 算法逻辑

```python
import json
import sys
from pathlib import Path

def check_convergence(review_dir: str, current_round: int,
                      threshold: float = 0.5, max_rounds: int = 4) -> dict:
    """
    收敛判定。满足任一条件即收敛：
    1. 达到最大轮数
    2. 连续两轮所有通用维度评分变化 < threshold
    3. 新一轮无新增批注且无评分修正
    """
    review_path = Path(review_dir)

    # 条件0：第1轮永远不收敛
    if current_round <= 1:
        return {"converged": False, "reason": "first_round", "round": current_round,
                "details": {}}

    # 条件1：达到最大轮数
    if current_round >= max_rounds:
        return {"converged": True, "reason": "max_rounds", "round": current_round,
                "details": {"max_rounds": max_rounds}}

    # 读取当前轮和上一轮的结果
    current_dir = review_path / f"r{current_round}"
    previous_dir = review_path / f"r{current_round - 1}"

    if not current_dir.exists() or not previous_dir.exists():
        return {"converged": False, "reason": "missing_data", "round": current_round,
                "details": {}}

    roles = ["planner", "programmer", "artist", "tester", "operator"]
    dimensions = [
        "completeness", "feasibility", "clarity", "risk_control",
        "player_experience", "complexity", "maintainability", "project_fit"
    ]

    max_delta = 0.0
    total_new_annotations = 0
    total_new_revisions = 0

    for role in roles:
        curr_file = current_dir / f"{role}.json"
        prev_file = previous_dir / f"{role}.json"

        if not curr_file.exists() or not prev_file.exists():
            continue

        curr = json.loads(curr_file.read_text(encoding="utf-8"))
        prev = json.loads(prev_file.read_text(encoding="utf-8"))

        # 计算评分变化
        for dim in dimensions:
            curr_score = curr.get("common_scores", {}).get(dim, {}).get("score", 0)
            prev_score = prev.get("common_scores", {}).get(dim, {}).get("score", 0)
            delta = abs(curr_score - prev_score)
            max_delta = max(max_delta, delta)

        # 统计新活动
        total_new_annotations += len(curr.get("annotations", []))
        total_new_revisions += len(curr.get("score_revisions", []))

    details = {
        "max_score_delta": max_delta,
        "new_annotations_count": total_new_annotations,
        "new_revisions_count": total_new_revisions,
    }

    # 条件2：评分稳定
    if max_delta < threshold:
        return {"converged": True, "reason": "score_stable",
                "round": current_round, "details": details}

    # 条件3：无新活动
    if total_new_annotations == 0 and total_new_revisions == 0:
        return {"converged": True, "reason": "no_new_activity",
                "round": current_round, "details": details}

    return {"converged": False, "reason": "not_converged",
            "round": current_round, "details": details}

if __name__ == "__main__":
    import argparse
    parser = argparse.ArgumentParser()
    parser.add_argument("--review-dir", required=True)
    parser.add_argument("--round", type=int, required=True)
    parser.add_argument("--threshold", type=float, default=0.5)
    parser.add_argument("--max-rounds", type=int, default=4)
    args = parser.parse_args()

    result = check_convergence(args.review_dir, args.round,
                               args.threshold, args.max_rounds)
    print(json.dumps(result, ensure_ascii=False))
```

---

## 7. 评分计算

### 7.1 脚本接口

```bash
python .claude/skills/review-doc/scripts/score_calculator.py \
  --review-dir .review \
  --doc-type "系统策划"
```

输出 `.review/calculated_scores.json`。

### 7.2 计算逻辑

```python
def calculate_final_scores(review_dir: str, doc_type: str) -> dict:
    """
    按打分理论计算最终分数。
    总分 = Σ(通用维度得分 × 文档类型权重) + Σ(角色专属维度得分 × 角色专属权重)

    通用维度得分 = Σ(各角色评分 × 角色权重) 的加权平均
    """

    # --- 权重矩阵（来自 scoring-theory.md）---

    # 通用维度的角色权重
    ROLE_WEIGHTS = {
        "completeness":      {"planner": 0.30, "programmer": 0.20, "artist": 0.10, "tester": 0.25, "operator": 0.15},
        "feasibility":       {"planner": 0.15, "programmer": 0.40, "artist": 0.15, "tester": 0.15, "operator": 0.15},
        "clarity":           {"planner": 0.20, "programmer": 0.20, "artist": 0.20, "tester": 0.20, "operator": 0.20},
        "risk_control":      {"planner": 0.20, "programmer": 0.30, "artist": 0.10, "tester": 0.25, "operator": 0.15},
        "player_experience": {"planner": 0.35, "programmer": 0.10, "artist": 0.20, "tester": 0.15, "operator": 0.20},
        "complexity":        {"planner": 0.25, "programmer": 0.35, "artist": 0.10, "tester": 0.15, "operator": 0.15},
        "maintainability":   {"planner": 0.20, "programmer": 0.35, "artist": 0.10, "tester": 0.20, "operator": 0.15},
        "project_fit":       {"planner": 0.25, "programmer": 0.25, "artist": 0.15, "tester": 0.15, "operator": 0.20},
    }

    # 通用维度的文档类型权重（占总分百分比）
    DOC_TYPE_WEIGHTS = {
        "系统策划": {"completeness": 15, "feasibility": 12, "clarity": 10, "risk_control": 8,
                    "player_experience": 8, "complexity": 8, "maintainability": 7, "project_fit": 7},
        "数值策划": {"completeness": 12, "feasibility": 10, "clarity": 12, "risk_control": 8,
                    "player_experience": 5, "complexity": 10, "maintainability": 8, "project_fit": 10},
        "关卡策划": {"completeness": 12, "feasibility": 10, "clarity": 10, "risk_control": 8,
                    "player_experience": 15, "complexity": 5, "maintainability": 5, "project_fit": 10},
        "运营策划": {"completeness": 12, "feasibility": 10, "clarity": 10, "risk_control": 8,
                    "player_experience": 8, "complexity": 5, "maintainability": 7, "project_fit": 10},
    }

    # 角色专属维度在总分中的占比
    ROLE_SPECIFIC_WEIGHTS = {
        "系统策划": {"planner": 7, "programmer": 7, "artist": 4, "tester": 4, "operator": 3},
        "数值策划": {"planner": 8, "programmer": 5, "artist": 3, "tester": 4, "operator": 5},
        "关卡策划": {"planner": 8, "programmer": 5, "artist": 6, "tester": 3, "operator": 3},
        "运营策划": {"planner": 5, "programmer": 5, "artist": 3, "tester": 5, "operator": 12},
    }

    # --- 读取最后一轮结果 ---
    review_path = Path(review_dir)
    # 找到最大轮次
    round_dirs = sorted([d for d in review_path.iterdir()
                         if d.is_dir() and d.name.startswith("r")],
                        key=lambda d: int(d.name[1:]))
    last_round_dir = round_dirs[-1]

    roles = ["planner", "programmer", "artist", "tester", "operator"]
    role_data = {}
    for role in roles:
        f = last_round_dir / f"{role}.json"
        if f.exists():
            role_data[role] = json.loads(f.read_text(encoding="utf-8"))

    # --- 计算通用维度加权得分 ---
    dim_weights = DOC_TYPE_WEIGHTS[doc_type]
    common_result = {}
    total_common = 0.0

    for dim, weight_pct in dim_weights.items():
        weighted_score = 0.0
        role_detail = {}
        for role in roles:
            score = role_data.get(role, {}).get("common_scores", {}).get(dim, {}).get("score", 5)
            role_weight = ROLE_WEIGHTS[dim][role]
            weighted_score += score * role_weight
            role_detail[role] = score

        # 维度贡献 = (加权分 / 10) × 权重% × 100
        contribution = (weighted_score / 10) * weight_pct
        total_common += contribution

        common_result[dim] = {
            "role_scores": role_detail,
            "weighted_score": round(weighted_score, 2),
            "weight_pct": weight_pct,
            "contribution": round(contribution, 2),
        }

    # --- 计算角色专属维度得分 ---
    role_specific_weights = ROLE_SPECIFIC_WEIGHTS[doc_type]
    role_specific_result = {}
    total_role_specific = 0.0

    for role in roles:
        role_scores = role_data.get(role, {}).get("role_scores", {})
        weight_pct = role_specific_weights[role]

        # 角色专属维度取平均
        if role_scores:
            scores = [v.get("score", 5) if isinstance(v, dict) else v
                      for v in role_scores.values()]
            avg_score = sum(scores) / len(scores)
        else:
            avg_score = 5.0

        contribution = (avg_score / 10) * weight_pct
        total_role_specific += contribution

        role_specific_result[role] = {
            "dimensions": {k: v.get("score", 5) if isinstance(v, dict) else v
                          for k, v in role_scores.items()},
            "avg_score": round(avg_score, 2),
            "weight_pct": weight_pct,
            "contribution": round(contribution, 2),
        }

    # --- 总分 ---
    total_score = round(total_common + total_role_specific, 1)

    # --- 否决线检查 ---
    veto_triggered = False
    veto_reasons = []

    for dim, info in common_result.items():
        if info["weighted_score"] <= 3.0:
            veto_triggered = True
            veto_reasons.append(f"通用维度「{dim}」加权得分 {info['weighted_score']} ≤ 3.0")
        if dim == "completeness" and info["weighted_score"] <= 4.0:
            veto_triggered = True
            veto_reasons.append(f"完整性 {info['weighted_score']} ≤ 4.0（底线维度）")

    for role, info in role_specific_result.items():
        for dim_name, score in info["dimensions"].items():
            if score <= 2.0:
                veto_triggered = True
                veto_reasons.append(f"角色专属维度「{role}.{dim_name}」= {score} ≤ 2.0")

    # --- 评级 ---
    if veto_triggered:
        rating = "D"
    elif total_score >= 90:
        rating = "S"
    elif total_score >= 80:
        rating = "A"
    elif total_score >= 70:
        rating = "B"
    elif total_score >= 60:
        rating = "C"
    else:
        rating = "D"

    return {
        "total_score": total_score,
        "rating": rating,
        "veto_triggered": veto_triggered,
        "veto_reasons": veto_reasons,
        "common_dimensions": common_result,
        "role_specific": role_specific_result,
        "doc_type": doc_type,
    }
```

---

## 8. 报告生成

### 8.1 脚本接口

```bash
python .claude/skills/review-doc/scripts/report_generator.py \
  --review-dir .review \
  --output .review/report.md
```

### 8.2 报告结构

```markdown
# 📊 策划文档评审报告

## 基本信息
- **文档名称**：xxx
- **文档类型**：系统策划
- **评审时间**：2026-03-04
- **评审轮数**：2

## 总评
- **总分**：82/100
- **评级**：A
- **一句话总结**：文档整体质量良好...

## 通用维度明细

| 维度 | 策划 | 程序 | 美术 | 测试 | 运营 | 加权分 | 贡献 |
|------|------|------|------|------|------|--------|------|
| 完整性 | 7 | 8 | 6 | 7 | 7 | 7.15 | 10.7 |
| ... | ... | ... | ... | ... | ... | ... | ... |

## 角色专属维度

### 策划
| 维度 | 分数 |
|------|------|
| 系统联动性 | 6 |
| ... | ... |

[...其他角色...]

## 否决线检查
✅ 通过（无触发项）

## 评分变化（多轮）

| 维度 | R1 | R2 | 变化 |
|------|-----|-----|------|
| 完整性 | 7.0 | 7.15 | +0.15 |
| ... | ... | ... | ... |

## 改进建议

### 🔴 必须修改
- ...

### 🟡 强烈建议
- ...

### 🟢 可选优化
- ...

## 争议裁决
| 争议点 | 各方观点 | 裁决 | 理由 |
|--------|---------|------|------|
| ... | ... | ... | ... |

## 批注全文
[按文档顺序列出所有批注及讨论线程]
```

---

## 9. 错误处理

### 9.1 Agent调用失败

如果某个角色Agent调用失败（超时、报错等）：

1. 主Agent记录错误信息
2. 该角色**不参与本轮评分**，不阻塞其他Agent
3. 在报告中标注"xx角色评审缺失"
4. 评分计算时，缺失角色的权重按比例分配给其他角色

### 9.2 JSON输出格式错误

如果Agent写入的JSON不合法：

1. 主Agent尝试读取文件
2. 如果解析失败，提醒该Agent重新写入（通过resume机制）
3. 最多重试1次，仍失败则标记为缺失

### 9.3 文档过长

如果文档超过上下文窗口限制：

1. 按章节分段
2. 每个Agent分段评审，结果合并
3. 或仅评审核心章节，跳过附录等辅助内容

---

## 10. 项目上下文配置

`.claude/skills/review-doc/config/project-context.json`：

```json
{
  "project_name": "xxx项目",
  "genre": "SLG",
  "tech_stack": "Unity 2022 + C# + Lua",
  "art_style": "写实3D",
  "target_platform": "iOS / Android",
  "team_size": "30人",
  "project_phase": "开发期",
  "existing_systems": ["战斗系统", "背包系统", "任务系统", "社交系统"],
  "constraints": ["需要支持弱网环境", "单包体不超过1.5GB"]
}
```

用户可按项目实际情况修改此文件，Agent评审时会参考这些信息。

---

## 11. 配置项汇总

在Skill的SKILL.md中，以下参数可调整：

| 配置 | 默认值 | 说明 |
|------|--------|------|
| 启用Agent | `["planner","programmer","artist","tester","operator"]` | 参与评审的角色列表，在 `project-context.json` 的 `enabled_agents` 中配置。producer 始终启用（汇总角色） |
| 最大轮数 | 4 | 含Round 1独立评审 |
| 收敛阈值 | 0.5 | 10分制下的最大评分变化 |
| Agent模型 | opus | 所有Agent统一使用opus |
| 工作目录 | `.review/` | 评审中间文件存放位置 |

---

## 12. 与其他子任务的接口

### 12.1 → T-0031 批注系统

批注数据直接来自 `.review/r{N}/*.json` 中的 `annotations` 字段。批注系统需要：

- 解析JSON中的批注数组
- 按 `paragraph_index` / `sentence_index` 锚定到文档原文
- 构建讨论线程（通过 `replies` 中的 `target_id` 关联）

### 12.2 → T-0032 Web前端

如果需要Web展示：
- 前端读取 `.review/report.md` 渲染报告
- 或读取 `.review/calculated_scores.json` + 各轮JSON 做可视化
- 评审进度可通过轮询 `.review/` 目录下文件变化来跟踪

### 12.3 → T-0033 Skill与后端接口

当前设计中Skill就是入口，无需额外后端。如果将来需要API化：

- 可通过 `claude -p "/review-doc path/to/doc.md"` 以headless模式调用
- 或将Python脚本独立为服务，Agent调用改为 `claude-agent-sdk`

---

## 13. 性能估算

| 环节 | 预估耗时 | 说明 |
|------|---------|------|
| 文档解析 | < 1s | Python脚本 |
| Round 1（5 Agent并行） | 30-60s | opus模型，并行调用 |
| 收敛判定 | < 1s | Python脚本 |
| 讨论轮（5 Agent并行） | 20-40s | 上下文更短 |
| 评分计算 | < 1s | Python脚本 |
| 制作人汇总 | 20-40s | opus模型 |
| 报告生成 | < 1s | Python脚本 |
| **总计（2轮收敛）** | **~1.5-2.5 min** | |
| **总计（4轮收敛）** | **~2.5-4 min** | |

全部使用opus模型，评审质量最高。

---

## 附录A：完整调用时序

```
用户                 主Agent(Skill)          子Agent(×5)         Python脚本
 │                      │                      │                    │
 │ /review-doc doc.md   │                      │                    │
 │─────────────────────→│                      │                    │
 │                      │                      │                    │
 │                      │ Read doc.md          │                    │
 │                      │────┐                 │                    │
 │                      │←───┘                 │                    │
 │                      │                      │                    │
 │                      │ Bash: doc_parser.py  │                    │
 │                      │──────────────────────────────────────────→│
 │                      │←─────────────────────────────────────────│
 │                      │                      │                    │
 │                      │ Agent × 5 (并行)     │                    │
 │                      │─────────────────────→│                    │
 │                      │                      │ Read doc           │
 │                      │                      │ Write r1/role.json │
 │                      │←─────────────────────│                    │
 │                      │                      │                    │
 │                      │ Bash: convergence.py │                    │
 │                      │──────────────────────────────────────────→│
 │                      │ {"converged": false}  │                    │
 │                      │←─────────────────────────────────────────│
 │                      │                      │                    │
 │                      │ Read r1/*.json       │                    │
 │                      │────┐                 │                    │
 │                      │←───┘                 │                    │
 │                      │                      │                    │
 │                      │ Agent × 5 (Round 2)  │                    │
 │                      │─────────────────────→│                    │
 │                      │                      │ Read r1/*.json     │
 │                      │                      │ Write r2/role.json │
 │                      │←─────────────────────│                    │
 │                      │                      │                    │
 │                      │ Bash: convergence.py │                    │
 │                      │──────────────────────────────────────────→│
 │                      │ {"converged": true}   │                    │
 │                      │←─────────────────────────────────────────│
 │                      │                      │                    │
 │                      │ Bash: score_calc.py  │                    │
 │                      │──────────────────────────────────────────→│
 │                      │←─────────────────────────────────────────│
 │                      │                      │                    │
 │                      │ Agent(producer)      │                    │
 │                      │─────────────────────→│                    │
 │                      │                      │ Write verdict.json │
 │                      │←─────────────────────│                    │
 │                      │                      │                    │
 │                      │ Bash: report_gen.py  │                    │
 │                      │──────────────────────────────────────────→│
 │                      │←─────────────────────────────────────────│
 │                      │                      │                    │
 │  输出评审报告         │                      │                    │
 │←─────────────────────│                      │                    │
```

---

## 附录B：文件目录总览

```
项目根目录/
├── .claude/
│   ├── agents/                              # 子Agent定义
│   │   ├── review-planner.md                # 策划评审Agent
│   │   ├── review-programmer.md             # 程序评审Agent
│   │   ├── review-artist.md                 # 美术评审Agent
│   │   ├── review-tester.md                 # 测试评审Agent
│   │   ├── review-operator.md               # 运营评审Agent
│   │   └── review-producer.md               # 制作人汇总Agent
│   └── skills/
│       └── review-doc/
│           ├── SKILL.md                     # Skill入口定义
│           ├── config/
│           │   ├── project-context.json     # 项目上下文 + 知识文件映射
│           │   ├── game-knowledge/          # 游戏内知识目录
│           │   │   ├── worldview.md         # 世界观、势力、术语规范
│           │   │   ├── design-philosophy.md # 设计哲学、系统规范
│           │   │   ├── game-systems-overview.md # 已有系统玩法概述
│           │   │   └── economy-model.md     # 经济体系、奖励红线
│           │   └── project-knowledge/       # 项目职能知识目录
│           │       ├── existing-systems.md  # 已有系统接口和约束
│           │       ├── tech-conventions.md  # 技术规范
│           │       ├── art-guidelines.md    # 美术规范
│           │       └── operation-guidelines.md # 运营规范
│           └── scripts/
│               ├── doc_parser.py            # 文档解析
│               ├── convergence.py           # 收敛判定
│               ├── score_calculator.py      # 评分计算
│               └── report_generator.py      # 报告生成
├── .review/                                 # 运行时工作目录
│   ├── parsed_doc.json
│   ├── r1/
│   │   ├── planner.json
│   │   ├── programmer.json
│   │   ├── artist.json
│   │   ├── tester.json
│   │   └── operator.json
│   ├── r2/
│   │   └── ...
│   ├── convergence_log.json
│   ├── calculated_scores.json
│   ├── producer_verdict.json
│   └── report.md
└── tasks/
    └── T-0025-design/
        ├── architecture.md                  # 高层设计
        ├── scoring-theory.md                # 打分理论
        ├── agent-team.md                    # 本文件
        └── prompts/                         # Prompt素材
            ├── common-dimensions.md
            ├── role-planner.md
            ├── role-programmer.md
            ├── role-artist.md
            ├── role-tester.md
            ├── role-operator.md
            └── role-producer.md
```
