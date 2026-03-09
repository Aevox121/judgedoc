# Web前端界面设计

> T-0032 设计产出 | 版本 v1.0 | 2026-03-05

---

## 1. 概述

Web前端为策划文档AI评审系统提供可视化界面，核心功能是 **实时评审进度追踪**、**文档批注视图** 和 **评分仪表盘**。用户可以在评审进行中实时观察各Agent的工作状态和产出，也可以在评审完成后回顾完整结果。

### 1.1 设计目标

- **实时追踪**：评审进行中可实时看到各Agent的完成状态和批注产出
- **逐轮回放**：支持按轮次查看每一轮的评审结果和评分变化
- 直观展示文档原文与多角色批注的对应关系
- 清晰呈现评分数据（总分、各维度、各角色）
- 支持按角色、维度、批注类型筛选批注
- 支持多轮评审的对比和讨论线程查看
- 响应式布局，支持桌面浏览器

### 1.2 技术栈

| 组件 | 技术 | 说明 |
|------|------|------|
| 框架 | React 18 + TypeScript | 组件化开发，类型安全 |
| 构建 | Vite | 快速开发和构建 |
| 样式 | TailwindCSS | 实用优先，快速布局 |
| 图表 | Recharts | React原生图表库，支持雷达图 |
| 路由 | React Router | SPA路由管理 |
| 后端 | FastAPI (Python) | 轻量后端，读取 `.review/` 数据 |

---

## 2. 页面结构

### 2.1 页面层级

```
/                          → 评审列表页（如果支持多次评审历史）
/review/:id                → 评审详情页（主界面）
  ├── Tab: 进度            → 实时评审进度（评审中默认Tab）
  ├── Tab: 总览            → 评分仪表盘（评审完成后默认Tab）
  ├── Tab: 文档批注        → 文档 + 批注视图
  ├── Tab: 评分明细        → 各维度详细得分
  └── Tab: 改进建议        → 制作人裁决和建议
```

### 2.2 主界面布局

评审详情页采用顶部导航 + Tab切换的布局：

```
┌──────────────────────────────────────────────────┐
│  顶部栏：文档名 | 状态徽章 | 总分(完成时) | 轮次    │
├──────────────────────────────────────────────────┤
│  [进度]  [总览]  [文档批注]  [评分明细]  [改进建议]  │
├──────────────────────────────────────────────────┤
│                                                  │
│              当前Tab内容区域                       │
│                                                  │
└──────────────────────────────────────────────────┘
```

### 2.3 状态感知

顶部栏的状态徽章根据评审阶段动态变化：

| 状态 | 徽章 | 颜色 | 说明 |
|------|------|------|------|
| `parsing` | 解析中 | 灰色 | 文档解析阶段 |
| `reviewing` | 评审中 R{N} | 蓝色脉冲 | 第N轮Agent评审进行中 |
| `converging` | 收敛检查 | 黄色 | 运行convergence.py |
| `calculating` | 计算评分 | 黄色 | 运行score_calculator.py |
| `producing` | 制作人汇总 | 紫色脉冲 | 制作人Agent工作中 |
| `generating` | 生成报告 | 黄色 | 运行report_generator.py |
| `completed` | 已完成 + 评级 | 按评级着色 | 评审结束 |

评审进行中时，"进度"Tab为默认Tab且带脉冲动画提示。评审完成后，"总览"Tab为默认。

---

## 3. 进度页（Progress）

### 3.1 整体布局

进度页展示评审的实时执行状态，分为上下两个区域：

```
┌───────────────────────────────────────────────────┐
│                                                   │
│   评审时间线（横向流程条）                           │
│                                                   │
│   [解析] ──→ [R1 独立评审] ──→ [收敛] ──→          │
│              ●策划 ✓程序 ◌美术 ◌测试 ◌运营          │
│                                                   │
│   ──→ [R2 讨论] ──→ [收敛] ──→ [评分] ──→          │
│       ●策划 ●程序 ●美术 ●测试 ●运营                  │
│                                                   │
│   ──→ [制作人] ──→ [报告] ──→ [完成]               │
│                                                   │
├───────────────────────────────────────────────────┤
│                                                   │
│   当前轮次详情区域（实时更新）                       │
│                                                   │
│   ┌──────┐ ┌──────┐ ┌──────┐ ┌──────┐ ┌──────┐   │
│   │ 策划  │ │ 程序  │ │ 美术  │ │ 测试  │ │ 运营  │  │
│   │ ✓完成 │ │ ✓完成 │ │ ⟳进行 │ │ ◌等待 │ │ ◌等待 │  │
│   │      │ │      │ │      │ │      │ │      │   │
│   │ 12批注│ │ 10批注│ │  ... │ │      │ │      │   │
│   │ 均分5.2│ │ 均分4.8│ │     │ │      │ │      │   │
│   └──────┘ └──────┘ └──────┘ └──────┘ └──────┘   │
│                                                   │
│   已完成Agent的批注实时流（最新产出）                 │
│                                                   │
└───────────────────────────────────────────────────┘
```

### 3.2 评审时间线

横向流程条，展示评审的完整流程节点：

```
○ 解析 → ● R1 独立评审 → ○ 收敛检查 → ○ R2 讨论 → ○ 收敛检查 → ○ 评分计算 → ○ 制作人汇总 → ○ 报告生成
```

节点状态：
- `○` 灰色空心：未开始
- `●` 蓝色实心 + 脉冲：进行中
- `✓` 绿色对勾：已完成
- `✗` 红色叉号：失败

每个评审轮次节点下方显示5个Agent的完成状态（小圆点），点击已完成的轮次节点可查看该轮的详细数据。

### 3.3 Agent状态卡片

每个Agent一个卡片，实时展示该Agent在当前轮次的状态：

#### 等待中状态
```
┌──────────────┐
│  🟠 测试      │
│  ◌ 等待中     │
│              │
└──────────────┘
```

#### 进行中状态
```
┌──────────────┐
│  🟣 美术      │
│  ⟳ 评审中...  │ ← 旋转动画
│              │
└──────────────┘
```

#### 已完成状态（展开摘要）
```
┌──────────────────────────┐
│  🟢 程序  ✓ 已完成        │
│                          │
│  通用维度均分: 4.8        │
│  专属维度均分: 3.5        │
│  批注数: 10              │
│  ├ 问题: 6               │
│  ├ 建议: 3               │
│  └ 疑问: 1               │
│                          │
│  一句话总评:              │
│  "帧同步方案几乎不可行..." │
│                          │
│  [查看详情 →]             │
└──────────────────────────┘
```

#### 失败状态
```
┌──────────────────────────┐
│  🔴 美术  ✗ 失败          │
│                          │
│  错误: Agent调用超时       │
│  该角色不参与本轮评分      │
└──────────────────────────┘
```

### 3.4 批注实时流

在Agent状态卡片下方，展示一个实时更新的批注流（类似消息流），最新产出的批注在最上面：

```
┌───────────────────────────────────────────────────┐
│  批注实时流 (当前轮次)                     筛选 ▾   │
├───────────────────────────────────────────────────┤
│                                                   │
│  🟢程序 刚刚                                       │
│  [问题] P27.S1 — "第1周：基础框架和协议；第2-3周..." │
│  5周的开发排期对于50v50实时对战系统严重不足...        │
│                                                   │
│  🔵策划 1分钟前                                    │
│  [问题] P5.S0 — "采用帧同步方案..."                │
│  帧同步方案是本文档最大的设计隐患...                 │
│                                                   │
│  🟢程序 2分钟前                                    │
│  [问题] P11.S1 — "实时对战：采用帧同步方案..."      │
│  帧同步方案在50v50的SLG手游中几乎不可行...           │
│                                                   │
│  ...                                              │
└───────────────────────────────────────────────────┘
```

### 3.5 轮次切换与历史回看

时间线上的每个已完成轮次节点可点击，切换查看该轮的状态：

- **点击 R1 节点**：显示R1所有Agent的评审结果摘要和批注
- **点击 R2 节点**：显示R2的讨论结果，包括replies和score_revisions
- **点击制作人节点**：显示制作人裁决结果

轮次间对比信息：
- 每个Agent卡片上显示评分变化箭头（如 `可行性: 4 → 5 ↑`）
- 新增批注和回复高亮标记

### 3.6 收敛检查结果展示

收敛检查完成后，在时间线的收敛节点处显示结果弹出框：

```
┌─ 收敛检查 (Round 1) ───────────────────┐
│                                        │
│  结果: 未收敛 → 进入下一轮讨论           │
│  原因: first_round                      │
│                                        │
│  最大评分变化: N/A (首轮)               │
│  新增批注数: 60                         │
│  评分修正数: 0                          │
│                                        │
└────────────────────────────────────────┘

┌─ 收敛检查 (Round 2) ───────────────────┐
│                                        │
│  结果: 已收敛 ✓                         │
│  原因: score_stable                     │
│                                        │
│  最大评分变化: 0.3 (< 阈值 0.5)         │
│  新增批注数: 5                          │
│  评分修正数: 3                          │
│                                        │
└────────────────────────────────────────┘
```

### 3.7 进度页→其他Tab的衔接

评审完成后：
- 进度页时间线全部变为绿色完成状态
- 底部显示最终结果摘要卡片：总分、评级、否决线状态
- 引导用户切换到"总览"Tab查看详细结果
- "总览""文档批注""评分明细""改进建议"Tab在评审进行中也可点击，展示已有数据（部分Agent完成时显示部分数据，未完成的位置显示占位符）

---

## 4. 总览页（Dashboard）

### 4.1 布局

```
┌─────────────────────┬─────────────────────────────┐
│                     │                             │
│   总分环形图         │     通用维度雷达图            │
│   43.2/100          │     (8维度 × 5角色叠加)      │
│   评级: D           │                             │
│                     │                             │
├─────────────────────┴─────────────────────────────┤
│                                                   │
│   否决线告警卡片（仅在触发时显示，红色背景）          │
│   - programmer.exception_handling = 2 ≤ 2.0       │
│   - artist.reference_completeness = 1 ≤ 2.0       │
│   - ...                                           │
│                                                   │
├───────────────────────────────────────────────────┤
│                                                   │
│   通用维度得分表（横向柱状图）                       │
│   完整性  ████████░░  4.75  (策5 程5 美4 测5 运4)  │
│   可行性  ████████░░  4.30  (策4 程4 美4 测5 运5)  │
│   清晰度  ██████████  5.80  (策6 程6 美5 测6 运6)  │
│   ...                                            │
│                                                   │
├──────────────────┬────────────────────────────────┤
│  角色专属维度      │   批注统计                      │
│  策划: 4.25 (7%)  │   总批注数: 60                  │
│  程序: 3.50 (7%)  │   问题: 28 | 建议: 18          │
│  美术: 3.00 (4%)  │   疑问: 10 | 肯定: 4           │
│  测试: 3.25 (4%)  │                               │
│  运营: 1.67 (3%)  │   角色分布饼图                  │
│                   │                               │
└──────────────────┴────────────────────────────────┘
```

### 4.2 组件说明

#### 总分环形图
- 环形进度条，颜色按评级变化：S=金色, A=绿色, B=蓝色, C=橙色, D=红色
- 中心显示分数和评级字母
- 底部一行显示文档类型和评审轮数

#### 通用维度雷达图
- 8个维度轴，每个轴范围0-10
- 5个角色各一条线，颜色区分（见5.2角色颜色方案）
- 可点击图例切换角色的显示/隐藏
- 另有一条粗线显示加权平均分

#### 否决线告警卡片
- 仅在 `veto_triggered=true` 时显示
- 红色背景 + 警告图标
- 列出所有触发的否决条件

#### 通用维度横向柱状图
- 每行一个维度，柱状图长度对应加权分（满分10）
- 柱状图内部按角色颜色分段显示各角色给分
- 右侧显示加权分数值

---

## 5. 文档批注页

### 5.1 布局

```
┌────────────────────────────────┬─────────────────────────┐
│                                │                         │
│   文档原文渲染区域               │   批注详情面板           │
│   （左侧，宽度60%）             │   （右侧，宽度40%）      │
│                                │                         │
│   # 联盟战争系统策划文档         │   ┌─────────────────┐   │
│                                │   │ 筛选栏            │   │
│   联盟战争是一个50v50的...       │   │ [角色] [类型]     │   │
│                                │   │ [维度] [轮次]     │   │
│   ████ 被批注的句子 ████        │   └─────────────────┘   │
│   (左侧显示角色色点标记)         │                         │
│                                │   ┌─ 程序 R1 ─────────┐ │
│   普通句子                      │   │ [问题] 帧同步方案   │ │
│                                │   │ 在弱网下不可行...   │ │
│   ████ 另一个被批注的句子 ████   │   │ 维度: feasibility  │ │
│                                │   │ 影响: -1.5         │ │
│                                │   ├─ 策划 R1 ─────────┤ │
│                                │   │ [问题] 帧同步方案   │ │
│                                │   │ 与弱网需求矛盾...   │ │
│                                │   └───────────────────┘ │
│                                │                         │
└────────────────────────────────┴─────────────────────────┘
```

### 5.2 角色颜色方案

| 角色 | 主色 | 色值 | 说明 |
|------|------|------|------|
| 策划 | 蓝色 | `#3B82F6` | 冷静、设计感 |
| 程序 | 绿色 | `#10B981` | 技术、代码 |
| 美术 | 紫色 | `#8B5CF6` | 创意、视觉 |
| 测试 | 橙色 | `#F59E0B` | 警示、发现问题 |
| 运营 | 红色 | `#EF4444` | 商业、运营 |
| 制作人 | 灰色 | `#6B7280` | 中立、裁决 |

### 5.3 文档渲染规则

#### 段落渲染
- 读取 `parsed_doc.json`，按段落顺序渲染
- `heading` 类型渲染为对应级别的HTML标题
- `text` 类型渲染为 `<p>` 段落
- `list` 类型渲染为 `<ul>/<ol>` 列表
- `table` 类型渲染为 `<table>` 表格

#### 句子级批注标记
- 每个句子渲染为独立的 `<span>` 元素，带 `data-paragraph` 和 `data-sentence` 属性
- 有批注的句子添加背景高亮色（浅黄色底）
- 句子左侧显示角色色点（最多5个色点，对应有批注的角色）
- 鼠标悬停显示批注数量 tooltip
- 点击句子：右侧面板滚动到该句子的批注列表

#### 批注密度热力条
- 文档左侧边栏显示一条纵向热力条
- 每个段落位置用颜色深浅表示批注密度（批注越多颜色越深）
- 点击热力条可快速跳转到对应段落

### 5.4 批注面板

#### 筛选栏
- **角色筛选**：5个角色的切换按钮（各自颜色），可多选
- **类型筛选**：concern / suggestion / question / approval 四种，可多选
- **维度筛选**：下拉选择某个评分维度，仅显示该维度相关批注
- **轮次筛选**：Round 1 / Round 2 / ... 可切换

#### 批注卡片
每条批注渲染为一个卡片：

```
┌─ 🟢程序 R1-003 ─────────────────┐
│ [问题]  维度: 可行性  影响: -1.5  │
│                                  │
│ > 采用帧同步方案                  │  ← 引用原文（灰色斜体）
│                                  │
│ 帧同步在50v50移动端弱网下几乎     │  ← 批注内容
│ 不可行...                        │
│                                  │
│ ┌─ 讨论线程 ──────────────────┐  │
│ │ 🔵策划 R2: [赞同] 认同...   │  │  ← replies
│ │ 🟠测试 R2: [赞同] 弱网下... │  │
│ └────────────────────────────┘  │
└──────────────────────────────────┘
```

卡片元素：
- 顶部：角色色标 + 角色名 + 批注ID + 轮次
- 标签行：批注类型标签（颜色编码）+ 维度 + score_impact
- 引用原文：灰色背景，显示 `original_text`
- 批注正文：`content` 字段
- 讨论线程：折叠展示该批注的所有 replies（通过 `target_id` 关联）

#### 批注排序
- 默认按文档位置排序（`paragraph_index` → `sentence_index`）
- 可切换为按影响度排序（`score_impact` 绝对值从大到小）
- 可切换为按角色分组

---

## 6. 评分明细页

### 6.1 布局

```
┌───────────────────────────────────────────────────┐
│                                                   │
│   通用维度明细表                                    │
│                                                   │
│   维度     | 策划 | 程序 | 美术 | 测试 | 运营 | 加权分│
│   完整性   |  5   |  5   |  4   |  5   |  4   | 4.75 │
│   可行性   |  4   |  4   |  4   |  5   |  5   | 4.30 │
│   ...                                             │
│                                                   │
│   (点击某行展开该维度的评分依据和改进建议)             │
│                                                   │
├───────────────────────────────────────────────────┤
│                                                   │
│   角色专属维度（按角色分Tab或手风琴展开）              │
│                                                   │
│   [策划] [程序] [美术] [测试] [运营]                 │
│                                                   │
│   ┌ 策划专属维度 ──────────────────────────────┐   │
│   │ 系统联动性    ███░░░░░░░  3/10             │   │
│   │ 数值合理性    ████░░░░░░  4/10             │   │
│   │ 乐趣核心      █████░░░░░  5/10             │   │
│   │ 交互设计      █████░░░░░  5/10             │   │
│   │                                            │   │
│   │ 平均分: 4.25 | 权重: 7% | 贡献: 2.98分     │   │
│   └────────────────────────────────────────────┘   │
│                                                   │
├───────────────────────────────────────────────────┤
│                                                   │
│   评分变化曲线（多轮评审时显示）                      │
│                                                   │
│   折线图：X轴=轮次, Y轴=分数                        │
│   每个通用维度一条线                                │
│                                                   │
└───────────────────────────────────────────────────┘
```

### 6.2 维度展开详情

点击通用维度表格的某一行，展开显示：

```
┌─ 可行性 (加权分: 4.30) ────────────────────────┐
│                                                │
│ 各角色评分依据:                                  │
│                                                │
│ 🔵策划 (4分): "文档提出50v50帧同步方案，这是     │
│ 一个高风险的技术方案选择..."                      │
│ 💡建议: 重新评估同步方案选择...                   │
│                                                │
│ 🟢程序 (4分): "帧同步在50v50的SLG手游中几乎     │
│ 不可行..."                                      │
│ 💡建议: 改为状态同步...                          │
│                                                │
│ 关联批注 (3条):                                 │
│ - programmer-R1-001: 帧同步100客户端几乎... (-2) │
│ - planner-R1-002: 5周排期严重不足 (-1.5)        │
│ - tester-R1-005: 帧同步自动化测试极困难 (-1)     │
│                                                │
└────────────────────────────────────────────────┘
```

---

## 7. 改进建议页

### 7.1 布局

```
┌───────────────────────────────────────────────────┐
│                                                   │
│   制作人总评                                       │
│   "《星际征途》联盟战争系统策划文档在核心玩法方向     │
│    上是正确的..."                                  │
│                                                   │
├───────────────────────────────────────────────────┤
│                                                   │
│   🔴 必须修改 (5项)                               │
│   ┌────────────────────────────────────────┐      │
│   │ 1. 【技术方案】将同步方案从帧同步改为    │      │
│   │    状态同步...                          │      │
│   │    [关联批注: programmer-R1-001, ...]   │      │
│   └────────────────────────────────────────┘      │
│   ...                                             │
│                                                   │
│   🟡 强烈建议 (10项)                              │
│   ...                                             │
│                                                   │
│   🟢 可选优化 (7项)                               │
│   ...                                             │
│                                                   │
├───────────────────────────────────────────────────┤
│                                                   │
│   争议裁决 (6项)                                   │
│                                                   │
│   ┌─ 帧同步 vs 状态同步 ─────────────────────┐    │
│   │ 涉及: 策划, 程序, 测试, 运营              │    │
│   │                                          │    │
│   │ 🔵策划: 已有降级方案                      │    │
│   │ 🟢程序: 帧同步对弱网不友好，风险高          │    │
│   │                                          │    │
│   │ 裁决: 帧同步方案必须更改为状态同步         │    │
│   │ 理由: 全部5个角色一致共识...              │    │
│   └──────────────────────────────────────────┘    │
│                                                   │
└───────────────────────────────────────────────────┘
```

### 7.2 改进项卡片

每个改进建议渲染为可折叠卡片：
- 收起状态：一行标题 + 优先级标签
- 展开状态：完整建议内容 + 关联批注链接（点击跳转到文档批注页的对应位置）

### 7.3 争议裁决卡片

每个争议裁决渲染为对比卡片：
- 左右分栏展示各方观点（角色色标区分）
- 底部显示制作人裁决（灰色背景，加粗）
- 裁决理由折叠展示

---

## 8. 交互设计

### 8.1 文档 ↔ 批注联动

| 操作 | 效果 |
|------|------|
| 点击文档中的被批注句子 | 右侧批注面板滚动到该句子的批注，高亮对应卡片 |
| 点击批注卡片中的引用原文 | 左侧文档滚动到该句子位置，闪烁高亮 |
| 鼠标悬停被批注句子 | 显示tooltip：批注数量、角色列表 |
| 鼠标悬停批注卡片 | 左侧对应句子高亮 |

### 8.2 筛选与过滤

| 筛选项 | 行为 |
|--------|------|
| 角色切换 | 文档中仅显示已选角色的批注色点，批注面板仅显示已选角色的卡片 |
| 类型切换 | 仅显示对应类型的批注 |
| 维度切换 | 仅显示关联到该维度的批注 |
| 轮次切换 | 切换显示不同轮次的批注（文档中的色点和面板内容同步切换） |

### 8.3 快捷键

| 快捷键 | 功能 |
|--------|------|
| `1-5` | 切换角色筛选 |
| `↑/↓` | 批注面板中上/下一条批注 |
| `Enter` | 跳转到当前批注对应的文档位置 |
| `Esc` | 清除所有筛选 |

---

## 9. 数据流

### 9.1 前端数据模型

```typescript
// 评审会话
interface ReviewSession {
  docPath: string;
  docType: string;
  reviewTime: string;
  totalRounds: number;
  parsedDoc: ParsedDocument;
  scores: CalculatedScores;
  verdict: ProducerVerdict | null;
  rounds: RoundData[];
}

// 解析后的文档
interface ParsedDocument {
  source: string;
  totalParagraphs: number;
  paragraphs: Paragraph[];
}

interface Paragraph {
  index: number;
  type: 'heading' | 'text' | 'list' | 'table';
  headingLevel: number;
  content: string;
  sentences: string[];
  sentenceCount: number;
}

// 每轮数据
interface RoundData {
  round: number;
  roles: Record<string, RoleReview>;
}

interface RoleReview {
  role: string;
  round: number;
  commonScores: Record<string, ScoreEntry>;
  roleScores: Record<string, ScoreEntry>;
  annotations: Annotation[];
  replies: Reply[];
  scoreRevisions: ScoreRevision[];
  summary: string;
}

interface ScoreEntry {
  score: number;
  evidence: string;
  suggestion: string;
}

interface Annotation {
  id: string;
  paragraphIndex: number;
  sentenceIndex: number;
  originalText: string;
  type: 'concern' | 'suggestion' | 'question' | 'approval';
  content: string;
  dimension: string;
  scoreImpact: number;
  // 前端注入
  _role: string;
  _round: number;
}

interface Reply {
  targetId: string;
  type: 'agree' | 'disagree' | 'supplement';
  content: string;
}

interface ScoreRevision {
  dimension: string;
  oldScore: number;
  newScore: number;
  reason: string;
}

// 计算得分
interface CalculatedScores {
  totalScore: number;
  rating: 'S' | 'A' | 'B' | 'C' | 'D';
  vetoTriggered: boolean;
  vetoReasons: string[];
  commonDimensions: Record<string, DimensionScore>;
  roleSpecific: Record<string, RoleSpecificScore>;
  docType: string;
}

// 制作人裁决
interface ProducerVerdict {
  verdicts: Verdict[];
  scoreAdjustments: Record<string, { adjustment: number; reason: string }>;
  finalComments: string;
  improvementPriorities: {
    mustFix: string[];
    shouldFix: string[];
    optional: string[];
  };
}
```

### 9.2 评审状态模型

```typescript
// 评审进度状态
interface ReviewStatus {
  phase: 'parsing' | 'reviewing' | 'converging' | 'calculating' | 'producing' | 'generating' | 'completed';
  currentRound: number;
  maxRounds: number;
  agentStatus: Record<string, AgentStatus>;
  convergenceLog: ConvergenceResult[];
  startTime: string;
  lastUpdate: string;
}

interface AgentStatus {
  role: string;
  state: 'pending' | 'running' | 'completed' | 'failed';
  completedAt?: string;
  error?: string;
  // 完成后可用
  summary?: string;
  annotationCount?: number;
  commonScoreAvg?: number;
  roleScoreAvg?: number;
}

interface ConvergenceResult {
  round: number;
  converged: boolean;
  reason: string;
  details: {
    maxScoreDelta?: number;
    newAnnotationsCount?: number;
    newRevisionsCount?: number;
  };
}
```

### 9.3 数据加载流程

**评审完成时**（一次性加载）：
```
前端启动
  │
  ├→ GET /api/reviews/:id
  │
  ├→ 后端读取 .review/ 目录下所有文件：
  │   ├── parsed_doc.json
  │   ├── r1/*.json, r2/*.json, ...
  │   ├── calculated_scores.json
  │   └── producer_verdict.json
  │
  ├→ 后端组装为统一的 ReviewSession 返回
  │
  └→ 前端接收数据，渲染各页面
```

**评审进行中**（轮询更新）：
```
前端启动
  │
  ├→ GET /api/reviews/:id/status    ← 获取当前状态
  │   返回: { phase, currentRound, agentStatus, ... }
  │
  ├→ 根据 phase 渲染进度页
  │
  ├→ 每3秒轮询 GET /api/reviews/:id/status
  │   │
  │   ├→ 检测到某Agent完成 → GET /api/reviews/:id/rounds/:round/:role
  │   │   返回该Agent的完整评审结果JSON → 更新Agent卡片 + 批注流
  │   │
  │   ├→ 检测到轮次完成 → GET /api/reviews/:id/rounds/:round
  │   │   返回该轮所有Agent的结果 → 更新时间线节点
  │   │
  │   ├→ 检测到收敛检查 → convergenceLog更新 → 渲染收敛结果
  │   │
  │   ├→ 检测到phase=completed → 停止轮询，一次性加载全量数据
  │   │
  │   └→ 3秒后继续轮询
  │
  └→ 评审完成 → 切换到总览Tab
```

### 9.4 后端状态推断

后端通过扫描 `.review/` 目录的文件存在性推断当前评审状态：

```python
def infer_review_status(review_dir: Path) -> ReviewStatus:
    """根据文件系统状态推断评审进度"""

    # 检查各阶段产物
    has_parsed = (review_dir / "parsed_doc.json").exists()
    has_scores = (review_dir / "calculated_scores.json").exists()
    has_verdict = (review_dir / "producer_verdict.json").exists()
    has_report = (review_dir / "report.md").exists()

    # 找到所有轮次目录
    round_dirs = sorted([d for d in review_dir.iterdir()
                         if d.is_dir() and d.name.startswith("r")
                         and d.name[1:].isdigit()])

    if has_report:
        phase = "completed"
    elif has_verdict:
        phase = "generating"
    elif has_scores:
        phase = "producing"
    elif not has_parsed:
        phase = "parsing"
    else:
        # 检查最新轮次中的Agent完成情况
        phase = "reviewing"

    # 推断每个Agent的状态
    roles = ["planner", "programmer", "artist", "tester", "operator"]
    current_round = len(round_dirs) if round_dirs else 1
    current_dir = review_dir / f"r{current_round}"

    agent_status = {}
    for role in roles:
        role_file = current_dir / f"{role}.json"
        if role_file.exists():
            state = "completed"
        elif current_dir.exists():
            state = "running"   # 该轮已开始但该Agent未完成
        else:
            state = "pending"
        agent_status[role] = {"role": role, "state": state}

    return ReviewStatus(phase=phase, currentRound=current_round, ...)
```

---

## 10. 后端API（简要）

> 详细API设计见 `design/api-design.md`（T-0033）

前端所需的最小API：

| 端点 | 方法 | 说明 |
|------|------|------|
| `/api/reviews` | GET | 评审列表（如有多次评审） |
| `/api/reviews/:id` | GET | 获取完整评审数据（含文档、各轮结果、得分、裁决） |
| `/api/reviews/:id/status` | GET | 获取评审实时状态（轮询用，轻量） |
| `/api/reviews/:id/rounds/:round` | GET | 获取某轮的全部Agent结果 |
| `/api/reviews/:id/rounds/:round/:role` | GET | 获取某轮某Agent的评审结果 |
| `/api/reviews/:id/document` | GET | 获取原始文档内容（Markdown原文） |

后端本质上是 `.review/` 目录的JSON文件读取器+状态推断器，无需数据库。

`/status` 端点设计要点：
- 响应体小（仅状态信息，不含评审内容），适合高频轮询
- 通过文件系统扫描推断状态（见9.4），无需额外状态存储
- 返回每个Agent的完成状态，前端据此决定是否拉取该Agent的详细数据

---

## 11. 组件清单

### 11.1 布局组件

| 组件 | 说明 |
|------|------|
| `AppLayout` | 顶部导航栏 + 主内容区 |
| `ReviewHeader` | 文档名、评级徽章、总分、评审时间 |
| `TabNavigation` | 4个Tab切换 |

### 11.2 进度页组件

| 组件 | 说明 |
|------|------|
| `ReviewTimeline` | 横向流程条（解析→R1→收敛→R2→...→完成） |
| `TimelineNode` | 单个流程节点（状态:等待/进行/完成/失败） |
| `AgentStatusGrid` | 5个Agent状态卡片的网格布局 |
| `AgentStatusCard` | 单个Agent状态卡片（等待/进行/完成/失败4种状态） |
| `AnnotationFeed` | 批注实时流（消息流式展示） |
| `FeedItem` | 实时流中的单条批注 |
| `ConvergencePopover` | 收敛检查结果弹出框 |
| `CompletionSummary` | 评审完成后的结果摘要卡片 |

### 11.3 总览页组件

| 组件 | 说明 |
|------|------|
| `ScoreRing` | 总分环形图 + 评级字母 |
| `RadarChart` | 通用维度雷达图（5角色叠加） |
| `VetoAlert` | 否决线告警卡片 |
| `DimensionBarChart` | 通用维度横向柱状图 |
| `RoleSpecificSummary` | 角色专属维度摘要卡片 |
| `AnnotationStats` | 批注统计（数量、类型分布、角色分布饼图） |

### 11.4 文档批注页组件

| 组件 | 说明 |
|------|------|
| `DocumentRenderer` | 文档原文渲染（段落、句子、标题、列表、表格） |
| `AnnotatedSentence` | 带批注标记的句子（高亮 + 角色色点） |
| `HeatmapBar` | 文档左侧批注密度热力条 |
| `AnnotationPanel` | 右侧批注面板（筛选 + 批注列表） |
| `AnnotationFilter` | 筛选栏（角色、类型、维度、轮次） |
| `AnnotationCard` | 单条批注卡片（含讨论线程） |
| `ReplyThread` | 讨论线程（赞同/反驳/补充） |

### 11.5 评分明细页组件

| 组件 | 说明 |
|------|------|
| `CommonScoreTable` | 通用维度得分表（可展开） |
| `DimensionDetail` | 维度展开详情（评分依据、建议、关联批注） |
| `RoleSpecificPanel` | 角色专属维度面板（Tab切换） |
| `ScoreTimeline` | 评分变化折线图（多轮对比） |

### 11.6 改进建议页组件

| 组件 | 说明 |
|------|------|
| `ProducerSummary` | 制作人总评 |
| `ImprovementList` | 分级改进建议列表 |
| `ImprovementCard` | 单个改进建议卡片（可折叠） |
| `DisputeCard` | 争议裁决卡片（多方观点对比） |

---

## 12. 目录结构

```
web/
├── package.json
├── tsconfig.json
├── vite.config.ts
├── tailwind.config.js
├── index.html
├── src/
│   ├── main.tsx
│   ├── App.tsx
│   ├── types/                  # TypeScript 类型定义
│   │   └── review.ts
│   ├── api/                    # API 调用
│   │   └── reviewApi.ts
│   ├── hooks/                  # 自定义 hooks
│   │   ├── useReviewData.ts
│   │   ├── useReviewStatus.ts  # 实时状态轮询
│   │   └── useAnnotationFilter.ts
│   ├── components/
│   │   ├── layout/             # 布局组件
│   │   │   ├── AppLayout.tsx
│   │   │   ├── ReviewHeader.tsx
│   │   │   ├── StatusBadge.tsx  # 状态徽章（解析中/评审中/已完成...）
│   │   │   └── TabNavigation.tsx
│   │   ├── progress/           # 进度页
│   │   │   ├── ReviewTimeline.tsx
│   │   │   ├── TimelineNode.tsx
│   │   │   ├── AgentStatusGrid.tsx
│   │   │   ├── AgentStatusCard.tsx
│   │   │   ├── AnnotationFeed.tsx
│   │   │   ├── ConvergencePopover.tsx
│   │   │   └── CompletionSummary.tsx
│   │   ├── dashboard/          # 总览页
│   │   │   ├── ScoreRing.tsx
│   │   │   ├── RadarChart.tsx
│   │   │   ├── VetoAlert.tsx
│   │   │   └── DimensionBarChart.tsx
│   │   ├── document/           # 文档批注页
│   │   │   ├── DocumentRenderer.tsx
│   │   │   ├── AnnotatedSentence.tsx
│   │   │   ├── HeatmapBar.tsx
│   │   │   ├── AnnotationPanel.tsx
│   │   │   ├── AnnotationFilter.tsx
│   │   │   └── AnnotationCard.tsx
│   │   ├── scores/             # 评分明细页
│   │   │   ├── CommonScoreTable.tsx
│   │   │   ├── DimensionDetail.tsx
│   │   │   └── ScoreTimeline.tsx
│   │   └── suggestions/        # 改进建议页
│   │       ├── ProducerSummary.tsx
│   │       ├── ImprovementCard.tsx
│   │       └── DisputeCard.tsx
│   └── pages/
│       ├── ProgressPage.tsx
│       ├── DashboardPage.tsx
│       ├── DocumentPage.tsx
│       ├── ScoresPage.tsx
│       └── SuggestionsPage.tsx
└── server/                     # 后端（FastAPI）
    ├── main.py
    └── review_reader.py
```

---

## 13. 响应式与性能

### 13.1 响应式策略

- 最低支持宽度：1280px（面向桌面浏览器）
- 文档批注页的左右分栏在窄屏下改为上下堆叠
- 雷达图和柱状图自适应容器宽度

### 13.2 性能考量

| 场景 | 优化策略 |
|------|---------|
| 大量批注（60+条） | 批注列表使用虚拟滚动 |
| 长文档渲染 | 段落懒加载，视口外段落延迟渲染 |
| 图表渲染 | 使用 `React.memo` 避免不必要的重绘 |
| 数据加载 | 首次加载全量数据，后续操作纯前端过滤 |

---

## 14. 设计决策记录

| 决策 | 选项 | 结论 | 理由 |
|------|------|------|------|
| 文档渲染方式 | Markdown渲染 vs 自定义渲染 | 自定义渲染 | 需要句子级DOM控制来实现批注锚定 |
| 批注面板位置 | 右侧固定 vs 内联 vs 浮层 | 右侧固定面板 | 文档和批注需同时可见，方便对照 |
| 数据获取 | WebSocket vs 轮询 vs 一次性 | 轮询(进行中) + 一次性(完成后) | 进行中3秒轮询status端点，Agent完成时增量拉取；评审完成后停止轮询，一次性加载全量 |
| 图表库 | Recharts vs Chart.js vs ECharts | Recharts | React原生集成最好，API简洁 |
| 后端框架 | FastAPI vs Flask vs Express | FastAPI | 与项目现有Python脚本技术栈一致 |
