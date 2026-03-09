# 策划文档AI评审系统 (JudgeDoc)

多Agent协作的策划文档评审打分系统。模拟游戏项目团队（策划/程序/美术/测试/运营），对策划文档进行多轮句子级批注评审，由制作人汇总裁决，输出结构化评分报告。

## 项目状态：优化阶段

设计与核心实现已完成（Phase 1-5），当前处于优化与集成测试阶段。

## 架构概览

```
用户 → /review-doc → SKILL.md(主Agent编排)
                        ├─ doc_parser.py        解析文档
                        ├─ 并行派发子Agent×N    独立评审(Round 1)
                        ├─ convergence.py       收敛判定
                        ├─ 并行派发子Agent×N    交叉讨论(Round 2+)
                        ├─ score_calculator.py  评分计算
                        ├─ review-producer      制作人裁决
                        └─ report_generator.py  生成报告
```

运行时中间文件写入 `.review/` 目录，完成后自动存档到 `.reviews/{id}/`。Web前端支持切换查看历史评审。

## 目录结构

```
.claude/
  agents/                         # 6个子Agent定义
    review-planner.md               策划
    review-programmer.md            程序
    review-artist.md                美术
    review-tester.md                测试
    review-operator.md              运营
    review-producer.md              制作人(汇总)
  skills/review-doc/
    SKILL.md                      # Skill入口，评审流程编排
    config/
      project-context.json          项目配置 + enabled_agents + 知识文件映射
      game-knowledge/               游戏内知识(世界观/设计哲学/系统概述/经济模型)
      project-knowledge/            项目职能知识(技术规范/美术规范/运营规范/已有系统)
    scripts/
      doc_parser.py                 文档解析(Markdown/Word→结构化段落+句子+图片)
      convergence.py                多轮收敛判定
      score_calculator.py           权重矩阵评分计算+否决线
      report_generator.py           Markdown报告生成
      archive_review.py             评审存档(复制.review/到.reviews/{id}/)
design/                           # 设计文档(已完成，作为参考)
  architecture.md                   系统高层设计
  agent-team.md                     Agent Team架构
  scoring-theory.md                 打分理论
  annotation-system.md              批注系统
  web-frontend.md                   Web前端设计
  api-design.md                     接口设计
  prompts/                          各角色Prompt素材
web/                              # Web前端 + 后端
  src/                              React + TypeScript + Vite + TailwindCSS
  server/main.py                    FastAPI后端(支持多评审存档，/api/reviews/{id}/...)
test/                             # 测试用策划文档
  sample-doc.md
  arena-system.md
```

## 关键配置

`project-context.json` 中的核心配置项：

| 配置 | 说明 |
|------|------|
| `enabled_agents` | 启用的评审角色列表，可按需裁剪（producer始终启用） |
| `game_knowledge_files` | 角色→游戏内知识文件映射 |
| `project_knowledge_files` | 角色→项目职能知识文件映射 |

SKILL.md 中的运行参数：

| 配置 | 默认值 |
|------|--------|
| 最大轮数 | 4 |
| 收敛阈值 | 0.5 |
| Agent模型 | opus |

## 开发任务

参见 [TODO.md](TODO.md)（Phase 6 集成测试进行中）

## 使用方式

```
/review-doc <文档路径> [文档类型]
```

文档类型可选：系统策划 / 数值策划 / 关卡策划 / 运营策划（默认：系统策划）
