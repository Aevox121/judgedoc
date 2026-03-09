---
task_id: T-0030
startdate: 2026-03-04
duedate: 2026-03-14
status: open
tags:
  - 普通任务
parent_task: T-0025
---

## 任务描述

设计多Agent协作评审的团队架构，包括Agent角色定义、Prompt设计、多轮编排流程、收敛判定逻辑。基于Claude Agent SDK实现。

## 目标

1. 定义各角色Agent的System Prompt和角色知识库
2. 设计多轮评审编排流程（独立评审 → 交叉讨论 → 汇总裁决）
3. 实现收敛判定算法（最大轮数 + 评分稳定性）
4. 设计Agent间通信协议和上下文共享机制

## 具体步骤

- [x] 设计各角色Agent的Prompt模板
- [x] 设计"共有知识"注入机制（项目背景、技术栈、美术风格等）
- [x] 设计多轮编排状态机
- [x] 实现收敛判定算法
- [x] 设计Agent间讨论的上下文传递格式
- [x] 输出完整设计文档到 `T-0025-design/agent-team.md`

## 进度整理

### 20260304

完成AgentTeam架构详细设计，产出 `T-0025-design/agent-team.md`（v1.0）。

**v1.0 → v2.0 架构调整**：
- ~~v1.0: 独立Python服务 + claude-agent-sdk query() API~~
- v2.0: 运行在本地Claude Code进程中，Skill + 子Agent + Python脚本

**核心设计决策**：
- **Skill入口**：`.claude/skills/review-doc/SKILL.md` 作为用户入口和流程编排者
- **子Agent评审**：`.claude/agents/review-*.md` 定义6个角色Agent（5评审 + 1制作人）
- **文件系统通信**：Agent通过Write工具将JSON结果写入 `.review/` 目录
- **Python脚本计算**：收敛判定、评分汇总、报告生成由确定性脚本完成
- **模型策略**：所有Agent统一使用opus

**设计涵盖内容**：
1. Skill流程设计（7步：初始化→独立评审→收敛→讨论→评分→制作人→报告）
2. 子Agent定义（6个角色，tools限制为Read/Write/Glob）
3. 结构化输出协议（JSON格式：评分+批注+回复+修正）
4. 上下文传递机制（主Agent读JSON拼接prompt）
5. 收敛判定算法（Python脚本，评分稳定性+活动检测）
6. 评分计算（权重矩阵+否决线，Python脚本）
7. 报告生成（Markdown格式）
8. 错误处理（Agent失败不阻塞、JSON校验、文档过长应对）
9. 项目上下文配置（project-context.json）
10. 性能估算（1-2.5分钟完成完整评审）
11. 与其他子任务的接口约定
12. 完整目录结构

