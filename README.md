# JudgeDoc - 多角色AI文档评审 Skill

一个基于 Claude Code 的多Agent协作文档评审系统。多个专业角色对文档进行句子级批注评审，支持多轮讨论收敛，最终由制作人汇总裁决，输出结构化评分报告。

## 特性

- **多角色并行评审** — 各角色从自身专业视角独立批注，句子级定位
- **多轮讨论收敛** — 评审Agent间交叉讨论，直到意见收敛或达到最大轮数
- **制作人裁决** — 汇总各角色意见，产出最终裁决与评分
- **多团队支持** — 内置游戏团队和互联网产品团队，可扩展
- **Web可视化** — React前端查看评审报告、批注详情、评分雷达图
- **文档格式支持** — Markdown、Word(.docx)，含图片提取与AI描述
- **Figma集成** — 可选提取Figma链接中的UI结构用于评审

## 评审团队

| 团队 | 角色 | 适用文档 |
|------|------|----------|
| 游戏团队 | 策划、客户端程序、服务器程序、美术、测试、运营、Agent专家 | 系统策划 / 数值策划 / 关卡策划 / 运营策划 |
| 互联网产品团队 | 产品经理、程序开发、质量保证、市场运营、Agent专家 | 产品PRD / 技术方案 / 运营方案 / 商业计划 |

## 安装

### 前置要求

- [Claude Code](https://docs.anthropic.com/en/docs/claude-code) CLI
- Python 3.10+
- Node.js 18+（Web前端可选）

### 安装步骤

1. 克隆仓库到你的项目目录：

```bash
git clone https://github.com/your-repo/JudgeDoc.git .claude/skills/review-doc-system
```

2. 将 Skill 和 Agent 定义复制到你的项目中（或直接在本仓库中使用）：

```
你的项目/
  .claude/
    agents/          ← 复制 .claude/agents/ 下的所有 review-*.md
    skills/
      review-doc/    ← 复制 .claude/skills/review-doc/ 整个目录
```

3. 安装 Python 依赖：

```bash
pip install python-docx
```

4. （可选）安装 Web 前端：

```bash
cd web && npm install
```

## 使用

在 Claude Code 中运行：

```
/review-doc <文档路径> [文档类型]
```

示例：

```
/review-doc inbox/design-doc.md 系统策划   # 文档放 inbox/ 收件箱（推荐）
/review-doc product-spec.docx 产品PRD
/review-doc my-plan.md              # 使用当前团队的默认文档类型
```

## 配置

首次使用前，需要从模板创建配置文件：

```bash
cd .claude/skills/review-doc/config

# 项目配置
cp project-context.example.json project-context.json

# 游戏知识（游戏团队使用）
cd game-knowledge
cp design-philosophy.example.md design-philosophy.md
cp worldview.example.md worldview.md
cp game-systems-overview.example.md game-systems-overview.md
cp economy-model.example.md economy-model.md

# 项目知识
cd ../project-knowledge
cp existing-systems.example.md existing-systems.md
cp tech-conventions.example.md tech-conventions.md
cp art-guidelines.example.md art-guidelines.md
cp operation-guidelines.example.md operation-guidelines.md
```

然后根据你的项目实际情况编辑这些文件。知识文件填写得越详细，评审质量越高。设置 `"no_knowledge": true` 可跳过知识注入，直接基于文档本身评审。

### 切换团队

编辑 `.claude/skills/review-doc/config/project-context.json`：

```json
{
  "team": "internet"
}
```

可选值：`"game"`（默认）、`"internet"`。

### 裁剪角色

在 `project-context.json` 中设置 `enabled_agents` 仅启用部分角色：

```json
{
  "enabled_agents": ["product_manager", "developer", "qa"]
}
```

不设置则启用当前团队的全部角色。

### 注入项目知识

在 `project-context.json` 中配置知识文件映射，各角色评审时会自动获取对应的项目知识：

```json
{
  "game_knowledge_files": {
    "planner": ["worldview.md", "design-philosophy.md"],
    "artist": ["art-guidelines.md"]
  },
  "project_knowledge_files": {
    "client_programmer": ["tech-conventions.md"],
    "server_programmer": ["tech-conventions.md", "existing-systems.md"]
  }
}
```

设置 `"no_knowledge": true` 可完全跳过知识注入，仅基于文档本身评审。

## Web 前端

启动后端和前端：

```bash
# 后端
cd web/server && python main.py

# 前端
cd web && npm run dev
```

访问 `http://localhost:5173` 查看评审报告，支持：
- 文档原文 + 句子级批注高亮
- 各角色评分雷达图
- 维度评分柱状图
- 评审进度时间线
- 历史评审存档切换

## 目录结构

```
.claude/
  agents/                         # 评审角色Agent定义
    review-planner.md               策划
    review-client-programmer.md     客户端程序
    review-server-programmer.md     服务器程序
    review-artist.md                美术
    review-tester.md                测试
    review-operator.md              运营
    review-product-manager.md       产品经理
    review-developer.md             程序开发
    review-qa.md                    质量保证
    review-marketing.md             市场运营
    review-agent-expert.md          Agent专家
    review-producer.md              制作人/汇总
  skills/review-doc/
    SKILL.md                        Skill入口，评审流程编排
    config/
      teams.json                    团队定义
      project-context.json          项目配置
      game-knowledge/               游戏项目知识文件
      project-knowledge/            项目职能知识文件
    scripts/
      doc_parser.py                 文档解析
      convergence.py                多轮收敛判定
      score_calculator.py           评分计算
      report_generator.py           报告生成
      archive_review.py             评审存档
      fix_json.py                   JSON修复工具
      figma_extractor.py            Figma数据提取
inbox/                              待评审文档收件箱（放此处再 /review-doc；文档不进 git）
web/
  server/main.py                    FastAPI后端
  src/                              React + TypeScript前端
test/                               示例测试文档
```

## License

MIT
