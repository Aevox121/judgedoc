# 知识库信息采集问卷

> 针对 AI Agent 沙盒模拟类游戏（类 AIvilization）的知识库信息采集。
> 各岗位独立填写对应问卷，填写完成后汇总写入知识库配置文件。

## 问卷清单

| 问卷 | 填写人 | 覆盖内容 | 写入目标 |
|------|--------|---------|---------|
| [planner.md](planner.md) | 主策划/系统策划/数值策划 | 世界观、设计哲学、系统概述、经济体系 | `game-knowledge/` 全部4个文件 |
| [programmer.md](programmer.md) | 主程序/服务端/客户端 | 已有系统接口、技术规范 | `project-knowledge/existing-systems.md` + `tech-conventions.md` |
| [artist.md](artist.md) | 美术总监/TA/UI | 美术风格、UI规范、资源管理 | `project-knowledge/art-guidelines.md` |
| [tester.md](tester.md) | QA负责人 | 测试环境、测试规范、验收标准 | `project-knowledge/` 补充测试相关章节 |
| [operator.md](operator.md) | 运营/数据/商业化 | 配置化、埋点、经济干预、商业化 | `project-knowledge/operation-guidelines.md` |
| [producer.md](producer.md) | 制作人/项目负责人 | 项目配置、角色权重、优先级、否决线 | `project-context.json` + 全局配置 |

## 填写顺序建议

```
1. 制作人  → 确定项目基础信息和评审配置
2. 策划    → 填写游戏设计核心内容（最大工作量）
3. 程序    → 填写技术接口和规范（依赖策划的系统描述）
4. 美术    → 填写美术规范
5. 运营    → 填写运营规范（依赖策划的经济设计和程序的接口）
6. 测试    → 填写测试规范（依赖所有其他岗位的内容）
```

## 填写完成后

1. 各岗位负责人交叉审核相邻岗位的内容
2. 将内容分别写入 `.claude/skills/review-doc/config/` 下对应文件
3. 用 `/review-doc test/sample-doc.md` 运行一次测试评审
4. 根据评审结果补充遗漏、修正不准确的描述
