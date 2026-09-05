export const meta = {
  name: 'judgedoc-review',
  description: 'JudgeDoc 多角色文档评审 — Workflow 编排版(SKILL.md prose 流程的代码化)',
  phases: [
    { title: '初始化', detail: '存档旧评审 + 解析文档 + 读配置' },
    { title: '评审', detail: '多角色并行评审 × 多轮,convergence.py 收敛判定' },
    { title: '裁决', detail: 'score_calculator 评分 + 制作人汇总' },
    { title: '报告', detail: 'report_generator 生成报告 + 存档' },
  ],
}

// ===== 入参 =====
// args: { dir, docPath, docType?, startTime, maxRounds? }
// 实测两次 maxRounds(数字字段)未到达脚本而字符串字段正常,原因未明——
// 故做归一化 + 开场打印 args 原貌以便定位;字符串形式也兼容
const ARGS = typeof args === 'string' ? JSON.parse(args) : (args || {})
log(`args 类型=${typeof args} 内容=${JSON.stringify(args).slice(0, 300)}`)
const DIR = ARGS.dir                  // JudgeDoc 绝对路径
const DOC = ARGS.docPath              // 待评审文档绝对路径
const START_TIME = ARGS.startTime     // ISO 时间戳(脚本内禁用 Date,从外部传入)
const DOC_TYPE_ARG = ARGS.docType || ''

const PY = 'PYTHONIOENCODING=utf-8 python'
// 一律绝对路径:子代理的 cd 复合命令可能被权限拦截,相对路径会从错误的 cwd 解析
// (实测教训:收敛判定 agent 曾因 cd 未生效报 "convergence.py does not exist")
const SCRIPTS = `${DIR}/.claude/skills/review-doc/scripts`
const REVIEW = `${DIR}/.review`

// 子代理统一用 sonnet:多Agent fan-out 不继承主会话模型(Fable/Opus 会迅速烧穿限额),
// 评审质量 sonnet 足够。如需更换,只改这一处。
const MODEL = 'sonnet'

// ===== Schemas =====
const INIT_SCHEMA = {
  type: 'object',
  required: ['team', 'docType', 'maxRounds', 'noKnowledge', 'roles', 'paragraphCount', 'existingImageFiles', 'producerAgentFile'],
  properties: {
    team: { type: 'string' },
    docType: { type: 'string' },
    maxRounds: { type: 'number' },
    noKnowledge: { type: 'boolean' },
    roles: {
      type: 'array',
      items: {
        type: 'object',
        required: ['role', 'agentFile', 'label'],
        properties: {
          role: { type: 'string', description: '角色ID,如 planner' },
          agentFile: { type: 'string', description: '.claude/agents/ 下的角色定义文件名,如 review-planner.md' },
          label: { type: 'string', description: '角色中文名,如 策划' },
        },
      },
    },
    producerAgentFile: { type: 'string', description: '制作人角色定义文件名' },
    paragraphCount: { type: 'number' },
    existingImageFiles: { type: 'array', items: { type: 'string' }, description: '磁盘上真实存在的图片绝对路径' },
  },
}

const REVIEW_SCHEMA = {
  type: 'object',
  required: ['ok', 'role', 'file', 'annotationCount', 'summary'],
  properties: {
    ok: { type: 'boolean' },
    role: { type: 'string' },
    file: { type: 'string' },
    annotationCount: { type: 'number' },
    summary: { type: 'string', description: '一句话总评' },
  },
}

const CONV_SCHEMA = {
  type: 'object',
  required: ['converged', 'reason', 'round'],
  properties: {
    converged: { type: 'boolean' },
    reason: { type: 'string' },
    round: { type: 'number' },
  },
}

const SIMPLE_SCHEMA = {
  type: 'object',
  required: ['ok', 'summary'],
  properties: { ok: { type: 'boolean' }, summary: { type: 'string' } },
}

const FINAL_SCHEMA = {
  type: 'object',
  required: ['ok', 'title', 'finalScore', 'verdict', 'reportPath'],
  properties: {
    ok: { type: 'boolean' },
    title: { type: 'string' },
    finalScore: { type: 'string', description: '最终总分,如 7.2/10' },
    verdict: { type: 'string', description: '制作人总评一句话' },
    reportPath: { type: 'string' },
    exportHtmlPath: { type: 'string', description: '存档时自动导出的自包含HTML报告绝对路径(存档stdout里有)' },
  },
}

// ===== Prompt 片段 =====
const NO_KNOWLEDGE_RULES = `【无知识模式】重要:本次评审不注入任何项目知识和项目信息,你必须完全基于文档本身内容进行评审。
严格禁止:
- 不得引用或假设任何项目特定的知识(项目名称、已有系统、技术栈、性能红线、美术规范数值、世界观设定、经济体系参数等)
- 不得使用"根据项目规范"、"按照技术红线"等措辞,除非文档本身提及
- 评分依据必须来自文档内容本身,而非外部项目知识`

const JSON_RULES = `【JSON安全规则】
- JSON字符串值中不得使用ASCII双引号(")。引用文档原文中的引号时改用中文引号「」或""。
- 写入后必须自校验:先运行 ${PY} "${SCRIPTS}/fix_json.py" <你的输出文件绝对路径>,再运行 ${PY} -c "import json; json.load(open(r'<你的输出文件绝对路径>', encoding='utf-8'))" 确认合法;不合法则修复重写,直到合法为止。
【批注格式规则】
- annotations数组中每条批注必须用标准字段名:paragraph_index(整数)、sentence_index(整数)、original_text(原文引用)、type(concern/suggestion/approval/question)、content、suggestion(具体可操作的修改建议,approval可留空)、dimension(关联维度)、score_impact(如-1.0)
- 不要使用target、target_index、quote、comment、category、severity等非标准字段名`

// 图片不做预消化:Read 工具天然多模态,角色 agent 直接看图,保真且带各自专业视角。
// (原 SKILL.md 的「图片分析」阶段是 prose 编排时代 prompt 塞不进图片的补丁,已废弃)
function readDocSteps(init) {
  const imgs = init.existingImageFiles
  const imgNote = imgs.length === 0
    ? `- 文档中引用的本地图片文件不存在,视为「配图不可用」,不要尝试读取;如配图缺失影响理解,可在批注中指出。`
    : `- 文档包含 ${imgs.length} 张本地图片,用 Read 工具直接查看图片内容。优先看与你评审维度相关的图;凡要针对某张图批注,必须先真实 Read 过它。图片清单:
${imgs.slice(0, 40).map(p => `  ${p}`).join('\n')}${imgs.length > 40 ? `\n  …等共${imgs.length}张` : ''}`
  return `- Read ${DOC} (待评审文档原文)。
${imgNote}
- Read ${DIR}/.review/parsed_doc.json (文档结构索引;批注定位必须使用其中的 paragraph_index 和 sentence_index)。`
}

function reviewPrompt(r, round, init) {
  const head = `你是文档评审子Agent。先 Read ${DIR}/.claude/agents/${r.agentFile} —— 这是你的角色定义,完全代入该角色(${r.label}),严格使用其中的评审视角、评分维度和输出JSON格式。

评审上下文:
- 文档类型: ${init.docType}
- 评审轮次: 第${round}轮${round === 1 ? '(独立评审)' : '(交叉讨论)'}

${NO_KNOWLEDGE_RULES}

阅读材料:
${readDocSteps(init)}`

  const discuss = round === 1 ? '' : `
交叉讨论材料(全部要读):
- 你上一轮的评审结果: ${DIR}/.review/r${round - 1}/${r.role}.json
- 其他角色上一轮的评审结果: ${init.roles.filter(x => x.role !== r.role).map(x => `${DIR}/.review/r${round - 1}/${x.role}.json (${x.label})`).join('、')}

讨论要求:
- 审阅其他角色的批注和评分,在 replies 中赞同/反驳/补充
- 如有新发现,添加新批注(本轮批注ID规范: ${r.role}-R${round}-XXX)
- 如讨论改变了你的判断,修正评分并在 score_revisions 中记录原因;无充分理由不要随意调整分数
- 将最终评分(已含修正)写入 common_scores 和 role_scores`

  return `${head}
${discuss}

输出:
- 将评审结果按角色定义的JSON格式写入 ${DIR}/.review/r${round}/${r.role}.json (目录不存在先创建)
- JSON中 role 字段为 "${r.role}",round 为 ${round},批注ID规范 ${r.role}-R${round}-XXX

${JSON_RULES}

完成后返回结构化结果(ok/role/file/annotationCount/summary)。`
}

// ===== token 记账 =====
// budget.spent() 只暴露本轮累计 output tokens:顺序 agent 可精确到个,
// 并行批次只能记轮级合计(逐 agent 精确数含 input/cache 由主会话跑完后解析 transcript 补全)
const tokenUsage = []
let tokenMark = budget.spent()
function recordTokens(stage) {
  const now = budget.spent()
  const delta = now - tokenMark
  tokenMark = now
  tokenUsage.push({ stage, outputTokens: delta })
  log(`[tokens] ${stage}: ${(delta / 1000).toFixed(1)}k output`)
}

// ===== 第一阶段:初始化 =====
phase('初始化')
log(`评审文档: ${DOC}`)

const init = await agent(`你是评审流程初始化Agent,目标项目 ${DIR}。所有命令和文件路径一律用绝对路径,不要依赖 cd。按顺序执行:

1. 若 ${REVIEW}/report.md 存在,先存档旧评审: ${PY} "${SCRIPTS}/archive_review.py"
   然后无论是否存档,彻底删除评审目录(含 images 子目录): rm -rf "${REVIEW}"
2. 解析文档: ${PY} "${SCRIPTS}/doc_parser.py" "${DOC}" --output "${REVIEW}/parsed_doc.json" --images-dir "${REVIEW}/images"
3. Read ${DIR}/.claude/skills/review-doc/config/project-context.json 和 ${DIR}/.claude/skills/review-doc/config/teams.json:
   - 确定 team(project-context.json 的 team 字段,默认 game)
   - 确定启用角色 enabled_agents;对每个角色,从团队配置 agents[role].agent_type 得到角色定义文件名 <agent_type>.md(位于 .claude/agents/),以及中文 label
   - producer 角色定义文件名取团队配置的 producer_agent_type + ".md"
   - max_rounds 取 project-context.json 的 max_rounds(默认4); no_knowledge 取其 no_knowledge(默认false)
   - 文档类型: ${DOC_TYPE_ARG ? `使用 "${DOC_TYPE_ARG}"` : '使用团队的 default_doc_type'}
4. 读 ${REVIEW}/parsed_doc.json,统计段落数;找出所有 type=="image" 段落引用的图片,逐一检查磁盘上是否真实存在(相对路径相对于文档所在目录或 ${REVIEW}/images 解析),只把真实存在的文件的绝对路径列入 existingImageFiles
5. 写 ${REVIEW}/meta.json (UTF-8):
   {"doc_path": "${DOC}", "doc_type": "<上面确定的文档类型>", "team": "<team>", "start_time": "${START_TIME}", "max_rounds": <max_rounds>, "convergence_threshold": 0.5, "enabled_agents": [<角色ID列表>], "no_knowledge": <no_knowledge>}

返回结构化结果。`, { label: 'init', phase: '初始化', schema: INIT_SCHEMA, model: MODEL })

if (!init) throw new Error('初始化Agent失败,终止评审')
recordTokens('init')
// ARGS.maxRounds 可覆盖配置里的轮数上限(如只跑1轮快速出报告);Number() 兜底字符串形式
const MAX_ROUNDS = Number(ARGS.maxRounds) || init.maxRounds
log(`团队=${init.team} 文档类型=${init.docType} 角色=${init.roles.map(r => r.label).join('/')} 段落=${init.paragraphCount} 图片=${init.existingImageFiles.length}张 max_rounds=${MAX_ROUNDS}`)

// ===== 第二阶段:多轮评审 + 收敛 =====
phase('评审')
let round = 1
let conv = { converged: false, reason: 'not_started', round: 0 }
while (true) {
  const results = await parallel(init.roles.map(r => () =>
    agent(reviewPrompt(r, round, init), { label: `${r.role}:R${round}`, phase: '评审', schema: REVIEW_SCHEMA, model: MODEL })))
  const okResults = results.filter(Boolean).filter(x => x.ok)
  log(`第${round}轮评审完成: ${okResults.length}/${init.roles.length} 角色成功, 批注 ${okResults.reduce((s, x) => s + x.annotationCount, 0)} 条`)
  // fail-stop:整轮全军覆没说明环境性问题(限额/网络),继续循环只会空烧,立即中止
  if (okResults.length === 0) throw new Error(`第${round}轮全部角色失败,中止评审(疑似限额/环境问题,修复后可 resume 续跑)`)
  recordTokens(`R${round}评审(${init.roles.length}角色并行合计)`)

  const convResult = await agent(`运行(绝对路径,不要 cd):
${PY} "${SCRIPTS}/convergence.py" --review-dir "${REVIEW}" --round ${round} --threshold 0.5 --max-rounds ${MAX_ROUNDS}
(脚本会自动把结果追加到 ${REVIEW}/convergence_log.json,不需要你手动追加)
解析 stdout 输出的 JSON,原样返回其中的 converged / reason / round 三个字段。`,
    { label: `收敛判定:R${round}`, phase: '评审', schema: CONV_SCHEMA, model: MODEL })
  // fail-stop:收敛判定失败时视为已收敛(宁可少跑不可空转),带着已有轮次直接进裁决
  conv = convResult || { converged: true, reason: 'convergence_agent_failed_failstop', round }
  log(`收敛判定 R${round}: converged=${conv.converged} (${conv.reason})`)
  recordTokens(`R${round}收敛判定`)

  if (conv.converged || round >= MAX_ROUNDS) break
  round++
}
const lastRound = round

// ===== 第四阶段:评分计算 + 制作人裁决 =====
phase('裁决')
const score = await agent(`运行(绝对路径,不要 cd):
${PY} "${SCRIPTS}/score_calculator.py" --review-dir "${REVIEW}" --doc-type "${init.docType}"
确认 ${REVIEW}/calculated_scores.json 已生成并 Read 它,返回 ok 和 summary(summary 里给出加权总分和各角色分数概览)。`,
  { label: 'score', phase: '裁决', schema: SIMPLE_SCHEMA, model: MODEL })
log(`评分计算: ${score ? score.summary : '失败'}`)
recordTokens('score')

const producer = await agent(`你是制作人汇总Agent。先 Read ${DIR}/.claude/agents/${init.producerAgentFile} —— 完全代入制作人角色,使用其中的裁决规则和输出JSON格式。

评审上下文:
- 文档类型: ${init.docType}
- 评审轮次: 共${lastRound}轮
- 【无知识模式】本次评审为无知识模式,不注入任何项目信息。请完全基于文档本身内容和各角色评审结果进行裁决。

阅读材料(全部要读):
- 各角色最后一轮评审结果: ${init.roles.map(r => `${DIR}/.review/r${lastRound}/${r.role}.json (${r.label})`).join('、')}
- 计算得分: ${DIR}/.review/calculated_scores.json
- 各轮收敛记录: ${DIR}/.review/convergence_log.json
${readDocSteps(init)}

请:
1. 识别各角色之间的争议点,对每个争议做出裁决
2. 审定最终评分,如需调整在 score_adjustments 中说明
3. 给出分级改进建议(must_fix / should_fix / optional)
4. 撰写制作人总评

将结果写入 ${DIR}/.review/producer_verdict.json。

${JSON_RULES}

完成后返回 ok 和 summary(summary 为制作人总评的浓缩)。`,
  { label: 'producer', phase: '裁决', schema: SIMPLE_SCHEMA, model: MODEL })
if (!producer || !producer.ok) log('警告: 制作人裁决Agent未成功,报告可能缺少裁决数据')
recordTokens('producer')

// ===== 第五阶段:报告 + 存档 =====
phase('报告')
const final = await agent(`按顺序执行(全部绝对路径,不要 cd):
1. 运行 ${PY} "${SCRIPTS}/report_generator.py" --review-dir "${REVIEW}" --output "${REVIEW}/report.md"
2. Read ${REVIEW}/report.md,从中提取最终总分和制作人总评
3. 根据文档内容和评审结果,生成一个≤10字的中文标题(概括文档核心主题,如「伙伴御魂系统」)
4. 运行存档: ${PY} "${SCRIPTS}/archive_review.py" --title "<你生成的标题>"
   (存档会自动导出自包含 HTML 报告到存档目录,stdout 的「HTML报告:」行即其路径)

返回: ok / title / finalScore(如 7.2/10) / verdict(制作人总评一句话) / reportPath(report.md 绝对路径) / exportHtmlPath(存档 stdout 里的 HTML 报告绝对路径)。`,
  { label: 'report', phase: '报告', schema: FINAL_SCHEMA, model: MODEL })

log(final ? `评审完成: 《${final.title}》 总分 ${final.finalScore}` : '报告阶段失败')
recordTokens('report')

return {
  tokenUsage,
  doc: DOC,
  docType: init.docType,
  team: init.team,
  rounds: lastRound,
  convergence: conv,
  scoreSummary: score ? score.summary : null,
  producerSummary: producer ? producer.summary : null,
  final,
}
