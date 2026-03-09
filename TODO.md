# 策划文档AI打分Skill - 开发任务

> 从设计任务 T-0025 自动生成，2026-03-05

## Phase 0: 项目初始化
- [x] 初始化项目结构（目录、git、依赖）
- [x] 配置开发环境和工具链
- [x] 通读 design/ 目录下所有设计文档

## Phase 1: 打分理论设计
Design reference: `design/scoring-theory.md`
- [x] 定义评分维度（完整性、可行性、清晰度、风险控制等 8项通用 + 各角色专属）
- [x] 为每个维度设计 1-10 分的锚定标尺（每一分意味着什么）
- [x] 建立角色 × 维度权重矩阵
- [x] 设计汇总算法（加权平均 + 否决机制）
- [x] 适配不同策划文档类型的权重调整策略（系统/数值/关卡/运营策划）

## Phase 2: AgentTeam架构设计
Design reference: `design/agent-team.md`
- [x] 定义各角色Agent的System Prompt（`.claude/agents/review-*.md` × 6）
- [x] 设计双层知识体系（游戏内知识 + 项目职能知识）及角色映射
- [x] 设计多轮评审编排流程（独立评审 → 交叉讨论 → 汇总裁决）
- [x] 实现收敛判定算法（`convergence.py`：最大轮数 + 评分稳定性 + 无新活动）
- [x] 设计Agent间通信协议（JSON文件 + `.review/` 目录）
- [x] 实现评分计算脚本（`score_calculator.py`）
- [x] 实现报告生成脚本（`report_generator.py`）
- [x] 端到端测试运行验证

## Phase 3: 批注系统与数据结构设计
Design reference: `design/annotation-system.md`
- [x] 实现策划文档解析（`doc_parser.py`：Markdown → 结构化段落+句子）
- [x] 设计句子级锚定机制（`paragraph_index` + `sentence_index` 二维坐标）
- [x] 设计批注数据模型（ID规范、类型、维度关联、score_impact）
- [x] 设计讨论线程模型（reply + score_revision）
- [x] 设计批注存储方案（文件系统 `.review/r{N}/{role}.json`）
- [x] 编写设计文档 `design/annotation-system.md`

## Phase 4: Web前端界面设计
Design reference: `design/web-frontend.md`
- [x] 确定前端技术栈（React + TypeScript + Vite + TailwindCSS + Recharts + FastAPI）
- [x] 设计文档渲染界面（原文 + 句子级批注叠加层 + 批注密度热力条）
- [x] 设计多角色批注展示（颜色区分、筛选栏、讨论线程、联动交互）
- [x] 设计多轮评审时间线视图（评分变化折线图）
- [x] 设计最终评分仪表盘（总分环形图、雷达图、横向柱状图、否决线告警）
- [x] 设计改进建议页（制作人总评、分级改进列表、争议裁决卡片）
- [x] 定义前端数据模型（TypeScript 接口定义）
- [x] 设计组件清单和目录结构
- [x] 前端实现（26个组件/页面 + FastAPI后端 + 类型系统 + 数据层）

## Phase 5: Skill与后端接口设计
Design reference: `design/api-design.md`
- [x] 设计Skill入口（SKILL.md：接收文档、启动评审、返回结果）
- [x] 定义REST API接口（状态查询、评审数据、轮次数据、文档、报告、元信息、错误日志）
- [x] 设计评审会话管理（单会话模型 + 归档扩展预留）
- [x] 定义Skill向后端推送批注数据的协议（文件系统解耦，Skill写文件→后端读文件）

## Phase 6: 集成与测试
- [ ] 全模块集成测试
- [ ] 端到端测试
- [ ] 性能测试与优化
- [ ] 使用文档编写

---

未关联到特定 Phase 的设计文件：
- `design/prompts/common-dimensions.md`
- `design/prompts/role-artist.md`
- `design/prompts/role-operator.md`
- `design/prompts/role-planner.md`
- `design/prompts/role-producer.md`
- `design/prompts/role-programmer.md`
- `design/prompts/role-tester.md`
