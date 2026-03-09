# 知识库信息采集问卷（v2 - 2026-03-09）

> 针对游戏项目的知识库信息采集。
> 各岗位独立填写对应问卷，填写完成后汇总写入知识库配置文件。
>
> **与旧版差异**：程序岗拆分为客户端程序、服务端程序两个角色；新增 Agent专家角色（针对AI/LLM驱动功能）。

## 问卷清单

| 问卷 | 填写人 | 覆盖内容 | 写入目标 |
|------|--------|---------|---------|
| [planner.md](planner.md) | 主策划/系统策划/数值策划 | 世界观、设计哲学、系统概述、经济体系 | `game-knowledge/` 全部4个文件 |
| [client-programmer.md](client-programmer.md) | 客户端主程序/TA程序 | 客户端架构、渲染方案、UI框架、资源管理 | `project-knowledge/existing-systems.md` + `tech-conventions.md`（客户端部分） |
| [server-programmer.md](server-programmer.md) | 服务端主程序/架构师 | 服务端架构、数据库设计、网络协议、并发安全 | `project-knowledge/existing-systems.md` + `tech-conventions.md`（服务端部分） |
| [agent-expert.md](agent-expert.md) | AI架构师/Prompt工程师 | LLM调用架构、Prompt工程规范、Agent流程、成本控制 | `project-knowledge/existing-systems.md` + `tech-conventions.md`（AI部分） |
| [artist.md](artist.md) | 美术总监/TA/UI | 美术风格、UI规范、资源管理 | `project-knowledge/art-guidelines.md` |
| [tester.md](tester.md) | QA负责人 | 测试环境、测试规范、验收标准 | `project-knowledge/` 补充测试相关章节 |
| [operator.md](operator.md) | 运营/数据/商业化 | 配置化、埋点、经济干预、商业化 | `project-knowledge/operation-guidelines.md` |
| [producer.md](producer.md) | 制作人/项目负责人 | 项目配置、角色权重、优先级、否决线 | `project-context.json` + 全局配置 |

## 填写顺序建议

```
1. 制作人        → 确定项目基础信息和评审配置
2. 策划          → 填写游戏设计核心内容（最大工作量）
3. 客户端程序    → 填写客户端技术方案和规范
4. 服务端程序    → 填写服务端技术方案和规范
5. Agent专家     → 填写AI/LLM架构和Prompt规范（依赖程序的技术选型）
6. 美术          → 填写美术规范
7. 运营          → 填写运营规范（依赖策划的经济设计和程序的接口）
8. 测试          → 填写测试规范（依赖所有其他岗位的内容）
```

## 填写完成后

1. 各岗位负责人交叉审核相邻岗位的内容
2. 将内容分别写入 `.claude/skills/review-doc/config/` 下对应文件
3. 用 `/review-doc test/sample-doc.md` 运行一次测试评审
4. 根据评审结果补充遗漏、修正不准确的描述
