---
name: review-doc
description: 多角色AI评审文档。支持多团队（游戏团队/互联网产品团队），对文档进行多轮、多角色句子级批注评审，最终由制作人汇总裁决。使用方法：/review-doc <文档路径> [文档类型]
---

# 多角色AI文档评审

> **Workflow 编排版**:本流程已有代码化编排实现 `workflow.js`(同目录)。在支持 Workflow 工具的环境中,优先用
> `Workflow({scriptPath: "<本目录>/workflow.js", args: {dir, docPath, docType?, startTime}})` 执行——
> 控制流(轮次循环/收敛判定/并行派发/失败兜底)由代码执行,子Agent 通过读取 `.claude/agents/<role>.md`
> 代入角色,产物与本文件描述的 prose 流程完全一致。不支持 Workflow 工具时,按下文 prose 流程人工编排。

## 参数

- `$ARGUMENTS`：使用格式 `<文档路径> [文档类型]`
  - 第一个参数为待评审文档路径（必填）
  - 第二个参数为文档类型（可选，默认取当前团队的 `default_doc_type`）
    - 游戏团队可选：系统策划 / 数值策划 / 关卡策划 / 运营策划
    - 互联网产品团队可选：产品PRD / 技术方案 / 运营方案 / 商业计划

## 执行流程

你是评审流程的编排者（主Agent），负责按以下步骤完整执行评审流程。

### 第一步：初始化

1. 解析 `$ARGUMENTS`，提取文档路径和文档类型
2. 确认文档路径存在，读取文档内容
3. 读取项目上下文配置：`.claude/skills/review-doc/config/project-context.json`
4. 读取团队配置：`.claude/skills/review-doc/config/teams.json`
5. 确定当前团队：从 `project-context.json` 的 `team` 字段获取（默认 `"game"`），然后从 `teams.json` 中加载对应团队配置
6. 确定启用的Agent：从 `project-context.json` 的 `enabled_agents` 读取。如未配置，使用当前团队的所有Agent。后续所有步骤仅针对启用的Agent执行。每个Agent的 `agent_type`（用于 subagent_type 参数）从团队配置的 `agents[role].agent_type` 获取。
7. 如果未指定文档类型，使用当前团队的 `default_doc_type`
8. 如果 `.review/` 目录已存在：
   - 如果包含已完成的评审（有 `report.md`），先自动存档：
     ```bash
     python .claude/skills/review-doc/scripts/archive_review.py
     ```
   - 无论是否存档，都必须**彻底删除** `.review/` 目录（包括images子目录），防止旧图片和旧数据残留：
     ```bash
     rm -rf .review
     ```
9. 运行文档解析（docx文件会自动提取图片到 `.review/images/`）：
   ```bash
   python .claude/skills/review-doc/scripts/doc_parser.py "$DOC_PATH" --output .review/parsed_doc.json --images-dir .review/images
   ```
10. 读取 `.review/parsed_doc.json` 确认解析成功
11. 检查 `parsed_doc.json` 中是否有 `type: "figma"` 的段落。如有且 `project-context.json` 中 `figma.enabled` 为 `true`：
   - 读取 Figma Token（从环境变量 `FIGMA_TOKEN` 或 `figma.token_env` 指定的环境变量）
   - 如果 Token 存在，运行 Figma 数据提取：
     ```bash
     python .claude/skills/review-doc/scripts/figma_extractor.py \
         --parsed-doc .review/parsed_doc.json \
         --output-dir .review/figma \
         --depth 3 --export-images
     ```
   - 读取 `.review/figma/figma_data.json` 确认提取成功
   - 如果 Token 不存在，输出提示"未配置 FIGMA_TOKEN，跳过 Figma 数据提取"并继续
12. 从 `project-context.json` 读取 `max_rounds`（如未配置，默认4）
13. 记录评审元信息到 `.review/meta.json`：
   ```json
   {
     "doc_path": "<文档路径>",
     "doc_type": "<文档类型>",
     "team": "<团队ID，如 game 或 internet>",
     "start_time": "<ISO时间>",
     "max_rounds": "<从project-context.json读取，默认4>",
     "convergence_threshold": 0.5,
     "enabled_agents": ["<启用的角色ID列表>"],
     "no_knowledge": false
   }
   ```

### 第二步：图片分析（如有图片）

检查 `parsed_doc.json` 中是否存在 `type: "image"` 的段落。如果没有图片，跳过此步骤。

如果有图片：

1. 收集所有图片文件名列表（来自 `parsed_doc.json` 中 `type: "image"` 段落的 `content` 字段）
2. 使用 Agent 工具派发图片分析Agent（subagent_type: `general-purpose`），让其逐一读取图片并生成描述：
   - 图片数 ≤ 20：派 1 个Agent
   - 图片数 > 20：按每批约 15 张分组，**并行**派发多个Agent

   每个Agent的prompt：
   ```
   请逐一使用 Read 工具读取以下图片文件，为每张图写一段简短的中文描述（1-3句话）。
   这些图片来自一份游戏策划文档，通常包含：UI界面设计、流程图、数据表格、系统架构图等。
   请重点关注图片中的：文字信息、UI元素布局、流程走向、数值数据、关键标注。

   图片文件列表：
   {每行一个绝对路径，如 D:\Projects\Work\Dev\JudgeDoc\.review\images\image_001.jpeg}

   请将所有描述以JSON格式写入文件 `.review/image_descriptions{_batch_N}.json`：
   {
     "image_001.jpeg": "图片描述...",
     "image_002.png": "图片描述..."
   }
   ```

3. 等待所有Agent完成后，如有多个batch文件则合并为 `.review/image_descriptions.json`
4. 读取确认生成成功

后续在构建 Agent prompt 中的「文档全文」时：
- 将每个**图片段落**替换为：`[图片 image_XXX.png: {该图片的描述}]`
- 将每个**Figma段落**替换为（如果有 figma_data.json 中的对应数据）：
  ```
  [Figma UI设计: {node_name}]
  链接: {url}
  节点结构:
  {structure_tree}
  样式: {style_summary}
  文本内容: {text_contents 前10项，逗号分隔}
  {component_stats}
  ```
  如果 Figma 数据提取失败，则替换为：`[Figma 链接: {url}（数据未提取）]`

使评审Agent能理解图片和UI设计内容而无需直接访问原始文件。

如果文档包含 Figma 链接且数据提取成功，在 Agent prompt 中额外添加以下引导提示（放在文档全文之前）：
```
本文档包含 Figma UI 设计，已提取为结构化信息（节点树、样式、文本内容）。
请特别关注：UI结构是否与文档描述的功能一致，并从你的专业角度审视UI设计的合理性。
```

### 第三步：准备知识注入

检查 `project-context.json` 中的 `no_knowledge` 配置：

- 如果 `no_knowledge` 为 `true`：**跳过本步骤**。后续所有 Agent prompt 中不注入任何知识内容，也不注入任何项目上下文信息（项目名称、类型、技术栈、已有系统、约束条件等均不注入）。评审将完全基于文档本身进行。具体的无知识模式prompt模板见第四步、第六步、第八步中的说明。
- 如果 `no_knowledge` 为 `false`（默认）：按以下流程准备知识内容。

根据 `project-context.json` 中的知识文件映射，为每个角色准备知识内容。

对于 `enabled_agents` 中的每个角色：
1. 从 `config/game-knowledge/` 读取该角色映射的游戏内知识文件
2. 从 `config/project-knowledge/` 读取该角色映射的项目职能知识文件
3. 将知识内容拼接为两个区块，用于注入Agent prompt

知识注入格式：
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

### 第四步：独立评审（Round 1）

使用 Agent 工具**在同一条消息中并行**派发 `enabled_agents` 中配置的子Agent。

**Agent派发规则：** 遍历 `enabled_agents` 列表，对于每个角色ID（如 `planner`、`product_manager`），从当前团队配置的 `agents` 字典中获取其 `agent_type` 字段（如 `review-planner`、`review-product-manager`），作为 Agent 工具的 `subagent_type` 参数。

例如，游戏团队派发：`review-planner`、`review-client-programmer`、`review-tester`...
互联网产品团队派发：`review-product-manager`、`review-developer`、`review-qa`...

每个Agent的prompt格式（根据 `no_knowledge` 配置选择不同模板）：

**当 `no_knowledge` 为 `false`（默认）时：**

```
请评审以下文档。

文档类型：{doc_type}
项目名称：{project_name}
项目概况：{project_context 基础信息}
评审轮次：第1轮（独立评审）

{该角色的知识注入内容}

待评审文档（原文，图片已替换为文字描述）：
{文档全文，其中图片段落替换为 [图片 image_XXX.png: 描述] 格式}

文档结构索引（用于批注定位，请使用这里的 paragraph_index 和 sentence_index）：
{parsed_doc.json 的内容}
```

**当 `no_knowledge` 为 `true` 时（不注入任何项目信息）：**

```
请评审以下文档。

文档类型：{doc_type}
评审轮次：第1轮（独立评审）

【无知识模式】重要：本次评审不注入任何项目知识和项目信息。你必须完全基于文档本身内容进行评审。
严格禁止：
- 不得引用或假设任何项目特定的知识（项目名称、已有系统、技术栈、性能红线、美术规范数值、世界观设定、经济体系参数等）
- 不得使用"根据项目规范"、"按照技术红线"等措辞，除非文档本身提及
- 评分依据必须来自文档内容本身，而非外部项目知识

待评审文档（原文，图片已替换为文字描述）：
{文档全文，其中图片段落替换为 [图片 image_XXX.png: 描述] 格式}

文档结构索引（用于批注定位，请使用这里的 paragraph_index 和 sentence_index）：
{parsed_doc.json 的内容}

【重要】请将评审结果以严格JSON格式写入：.review/r1/{role}.json
JSON格式参考你的Agent定义中的输出要求。

【JSON安全规则】
- 在JSON字符串值中，不得使用ASCII双引号（"）。如需引用中文内容中的引号，使用中文引号「」或""替代。
- 示例：正确写法是 "底部显示「关注对方玩家」按钮"，错误写法是 "底部显示"关注对方玩家"按钮"
- 写入文件前请确保JSON格式合法。

【批注格式规则】
- annotations数组中的每条批注必须包含以下字段：paragraph_index（整数）、sentence_index（整数）、original_text（原文引用）、type（concern/suggestion/approval/question）、content（批注内容）、suggestion（修改建议，针对该批注给出具体可操作的改进方向；type为approval时可留空）、dimension（关联维度）、score_impact（对该维度的分数影响，如-1.0）
- 不要使用target、target_index、quote、comment、category、severity等非标准字段名
```

等待所有Agent完成。如果某个Agent失败，记录错误但不阻塞其他Agent。

每轮评审完成后，运行JSON校验修复：
```bash
python .claude/skills/review-doc/scripts/fix_json.py .review/r1/*.json
```

### 第五步：收敛判定

所有Agent完成后，运行收敛检查：

```bash
python .claude/skills/review-doc/scripts/convergence.py --review-dir .review --round 1 --threshold 0.5 --max-rounds {max_rounds}
```

解析stdout输出的JSON结果。

- 如果 `converged=false` 且 `round < max_rounds`：进入第六步（交叉讨论）
- 如果 `converged=true` 或 `round >= max_rounds`：跳到第七步（评分计算）

将每轮收敛结果追加到 `.review/convergence_log.json`（JSON数组格式）。

### 第六步：交叉讨论（Round 2+）

读取上一轮所有角色的结果JSON文件（`.review/r{N-1}/*.json`）。

再次并行派发 `enabled_agents` 中的子Agent，prompt中注入上轮结果（根据 `no_knowledge` 配置选择不同模板）：

**当 `no_knowledge` 为 `false`（默认）时，prompt头部为：**

```
请进行第{N}轮讨论评审。

文档类型：{doc_type}
项目名称：{project_name}
评审轮次：第{N}轮（交叉讨论）

{该角色的知识注入内容}
```

**当 `no_knowledge` 为 `true` 时，prompt头部为：**

```
请进行第{N}轮讨论评审。

文档类型：{doc_type}
评审轮次：第{N}轮（交叉讨论）

【无知识模式】重要：本次评审不注入任何项目知识和项目信息。你必须完全基于文档本身内容进行评审。
严格禁止：
- 不得引用或假设任何项目特定的知识（项目名称、已有系统、技术栈、性能红线、美术规范数值、世界观设定、经济体系参数等）
- 不得使用"根据项目规范"、"按照技术红线"等措辞，除非文档本身提及
- 评分依据必须来自文档内容本身，而非外部项目知识
```

**以下为两种模式共用的prompt后续部分：**

```
你上一轮的评审结果：
{.review/r{N-1}/{role}.json 的内容}

其他角色上一轮的评审结果（遍历 enabled_agents，跳过自己的角色，使用团队配置中的 label 作为标题）：
--- {角色label} ---
{.review/r{N-1}/{role}.json 的内容}
（对每个启用的角色重复，跳过当前角色自己）

原始文档（图片已替换为文字描述）：
{文档全文，其中图片段落替换为 [图片 image_XXX.png: 描述] 格式}

文档结构索引：
{parsed_doc.json 的内容}

讨论要求：
- 审阅其他角色的批注和评分，赞同/反驳/补充
- 如有新发现，添加新批注（使用本轮的批注ID规范：{role}-R{N}-XXX）
- 如讨论改变了你的判断，修正评分并在 score_revisions 中记录原因
- 无充分理由不要随意调整分数
- 将最终评分（已含修正）写入 common_scores 和 role_scores

请将本轮结果写入：.review/r{N}/{role}.json

【JSON安全规则】
- 在JSON字符串值中，不得使用ASCII双引号（"）。如需引用中文内容中的引号，使用中文引号「」或""替代。
- 写入文件前请确保JSON格式合法。

【批注格式规则】
- annotations数组中的每条批注必须使用标准字段名：paragraph_index、sentence_index、original_text、type、content、suggestion、dimension、score_impact
- 不要使用target、target_index、quote、comment、category、severity等非标准字段名
```

完成后先运行JSON校验修复：
```bash
python .claude/skills/review-doc/scripts/fix_json.py .review/r{N}/*.json
```
然后再次运行 convergence.py，循环直到收敛或达到最大轮数。

### 第七步：评分计算

```bash
python .claude/skills/review-doc/scripts/score_calculator.py --review-dir .review --doc-type "{doc_type}"
```

确认 `.review/calculated_scores.json` 已生成，读取结果。

### 第八步：制作人汇总

读取最后一轮所有角色的JSON结果和计算得分。

派发 `review-producer` 子Agent（根据 `no_knowledge` 配置选择不同模板）：

**当 `no_knowledge` 为 `false`（默认）时：**

```
你是制作人，请对评审结果进行最终汇总裁决。

文档类型：{doc_type}
项目名称：{project_name}
评审轮次：共{N}轮

{制作人角色的知识注入内容}
```

**当 `no_knowledge` 为 `true` 时：**

```
你是制作人，请对评审结果进行最终汇总裁决。

文档类型：{doc_type}
评审轮次：共{N}轮

【无知识模式】本次评审为无知识模式，不注入任何项目信息。请完全基于文档本身内容和各角色评审结果进行裁决。
```

**以下为两种模式共用的prompt后续部分：**

```
各角色最后一轮评审结果（遍历 enabled_agents，使用团队配置中的 label 作为标题）：
--- {角色label} ---
{最后一轮 {role}.json}
（对每个启用的角色重复）

计算得分：
{calculated_scores.json 的内容}

各轮收敛记录：
{convergence_log.json 的内容}

请：
1. 识别各角色之间的争议点，对每个争议做出裁决
2. 审定最终评分，如需调整在 score_adjustments 中说明
3. 给出分级改进建议（must_fix / should_fix / optional）
4. 撰写制作人总评

将结果写入：.review/producer_verdict.json
JSON格式参考你的Agent定义中的输出要求。
```

### 第九步：生成报告

```bash
python .claude/skills/review-doc/scripts/report_generator.py --review-dir .review --output .review/report.md
```

### 第十步：存档评审

根据文档内容和评审结果，生成一个简短的中文标题（10字以内，概括文档核心主题，如"伙伴御魂系统"、"竞技场匹配机制"），然后运行存档：

```bash
python .claude/skills/review-doc/scripts/archive_review.py --title "<AI生成的标题>"
```

存档时会自动导出一份自包含 HTML 报告到存档目录（`.reviews/{id}/<标题>_评审报告.html`，双击即可离线查看，与 Web 界面同款交互）。存档脚本 stdout 会打印 HTML 路径。

### 第十一步：输出结果

1. 读取 `.review/report.md`
2. 将报告内容完整输出给用户，并附上存档目录里自动导出的 HTML 报告路径
3. 告知用户可以通过 Web 界面查看详细的批注和评分数据，并可在历史评审中切换查看

## 规则

- 所有中间文件存放在 `.review/` 目录
- 评审完成后 `.review/` 目录保留供用户查阅和Web界面展示
- 最大评审轮数：从 `project-context.json` 的 `max_rounds` 读取，默认4（含Round 1独立评审）
- 收敛阈值：0.5（10分制）
- 所有子Agent统一使用 opus 模型
- 如果某个Agent调用失败，记录错误到 `.review/errors.json` 并继续
- 如果Agent写入的JSON格式不合法，重试一次，仍失败则标记该角色缺失
- 每完成一个关键步骤（解析、每轮评审、评分计算、制作人裁决、报告生成），输出一行简短的进度提示

## 上下文大小控制

如果文档非常长（估计超过 50K tokens），采取以下措施：
- 文档注入时仅保留核心章节，跳过附录、变更日志等辅助内容
- 讨论轮中只注入 score_impact 绝对值 >= 0.5 的批注，低影响批注省略
- 其他Agent的评分用精简表格概览替代完整JSON
