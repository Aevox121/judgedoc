"""生成自包含的评审报告 HTML 文件，可离线分享查看。

两种模式：
1. inject_export_data() — 将数据注入预构建的 React 单文件模板（功能完整，带交互）
2. generate_export_html() — 纯 Python 生成的轻量静态 HTML（备用）

也可作为 CLI 直接调用（评审存档时由 archive_review.py 自动触发）：
    python export_html.py --review-dir <评审目录> [--review-id <id>] [--output <文件>]
"""
import json
import base64
import re
from pathlib import Path

# Pre-built React app template path (built by `npm run build:export`)
_TEMPLATE_DIR = Path(__file__).resolve().parent.parent / "dist-export"
_TEMPLATE_FILE = _TEMPLATE_DIR / "index.html"


def _collect_image_data_uris(review_dir: Path) -> dict[str, str]:
    """Collect images as base64 data URIs from review directory."""
    uris = {}
    images_dir = review_dir / "images"
    if not images_dir.exists():
        return uris
    mime_map = {
        ".png": "image/png", ".jpg": "image/jpeg", ".jpeg": "image/jpeg",
        ".gif": "image/gif", ".webp": "image/webp", ".svg": "image/svg+xml",
    }
    for img_file in images_dir.iterdir():
        ext = img_file.suffix.lower()
        if ext in mime_map:
            b64 = base64.b64encode(img_file.read_bytes()).decode("ascii")
            uris[img_file.name] = f"data:{mime_map[ext]};base64,{b64}"
    return uris


def inject_export_data(
    review_data: dict,
    embed_images: bool = True,
    review_dir: Path | None = None,
) -> str:
    """将评审数据注入预构建的 React 单文件 HTML 模板。

    生成的 HTML 具有与 Web 界面完全一致的交互功能（筛选、跳转、文档批注等）。
    """
    if not _TEMPLATE_FILE.exists():
        raise FileNotFoundError(
            f"Export template not found at {_TEMPLATE_FILE}. "
            f"Run `cd web && npm run build:export` first."
        )

    template = _TEMPLATE_FILE.read_text(encoding="utf-8")

    # Collect image data URIs
    image_uris = {}
    if embed_images and review_dir:
        image_uris = _collect_image_data_uris(review_dir)

    data_json = json.dumps(review_data, ensure_ascii=False)
    images_json = json.dumps(image_uris, ensure_ascii=False)

    title = review_data.get("title") or Path(review_data.get("docPath", "")).stem or "评审报告"

    # Inject data before the closing </head> tag as a script block
    inject_script = (
        f'<script>window.__EXPORT_DATA__={data_json};'
        f'window.__EXPORT_IMAGES__={images_json};</script>'
    )
    html = template.replace("</head>", f"{inject_script}\n</head>", 1)

    # Update <title>
    html = html.replace("<title>web</title>", f"<title>{_escape_html(title)} — AI评审报告</title>", 1)

    # Remove external favicon reference (won't work offline)
    html = html.replace('<link rel="icon" type="image/svg+xml" href="/vite.svg" />', '', 1)

    return html


def generate_export_html(review_data: dict, embed_images: bool = False, review_dir: Path | None = None) -> str:
    """备用：纯 Python 生成的轻量静态 HTML（无完整交互功能）。"""
    image_data_uris = {}
    if embed_images and review_dir:
        image_data_uris = _collect_image_data_uris(review_dir)

    data_json = json.dumps(review_data, ensure_ascii=False, indent=None)
    images_json = json.dumps(image_data_uris, ensure_ascii=False) if image_data_uris else "{}"

    title = review_data.get("title") or Path(review_data.get("docPath", "")).stem or "评审报告"

    return _HTML_TEMPLATE.replace("__DATA_JSON__", data_json) \
                         .replace("__IMAGES_JSON__", images_json) \
                         .replace("__PAGE_TITLE__", _escape_html(title))


def _escape_html(s: str) -> str:
    return s.replace("&", "&amp;").replace("<", "&lt;").replace(">", "&gt;").replace('"', "&quot;")


# ─── HTML Template ────────────────────────────────────────────────────────────

_HTML_TEMPLATE = r'''<!DOCTYPE html>
<html lang="zh-CN">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>__PAGE_TITLE__ — AI评审报告</title>
<style>
/* ── Reset & Base ─────────────────────── */
*,*::before,*::after{box-sizing:border-box;margin:0;padding:0}
html{font-size:14px;-webkit-text-size-adjust:100%}
body{font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,"Helvetica Neue",Arial,"Noto Sans SC",sans-serif;
  color:#1e293b;background:#f8fafc;line-height:1.6;min-height:100vh}
h1,h2,h3,h4{font-weight:600;line-height:1.3}
a{color:#3b82f6;text-decoration:none}

/* ── Layout ───────────────────────────── */
.page-header{background:linear-gradient(135deg,#1e293b 0%,#334155 100%);color:#fff;padding:2rem 0}
.container{max-width:1200px;margin:0 auto;padding:0 1.5rem}
.header-inner{display:flex;align-items:center;gap:2.5rem;flex-wrap:wrap}
.header-meta{flex:1;min-width:260px}
.header-meta h1{font-size:1.6rem;font-weight:700;margin-bottom:0.3rem}
.header-meta .meta-line{font-size:0.85rem;color:#94a3b8}
.header-score{display:flex;align-items:center;gap:1.5rem}

/* ── Tabs ─────────────────────────────── */
.tabs{display:flex;gap:0;background:#fff;border-bottom:1px solid #e2e8f0;position:sticky;top:0;z-index:10}
.tab-btn{padding:0.85rem 1.5rem;font-size:0.9rem;font-weight:500;color:#64748b;border:none;background:none;
  cursor:pointer;border-bottom:2px solid transparent;transition:all 0.2s}
.tab-btn:hover{color:#1e293b;background:#f8fafc}
.tab-btn.active{color:#3b82f6;border-bottom-color:#3b82f6;font-weight:600}
.tab-panel{display:none;padding:1.5rem 0}
.tab-panel.active{display:block}

/* ── Cards ────────────────────────────── */
.card{background:#fff;border-radius:0.75rem;box-shadow:0 1px 3px rgba(0,0,0,0.06);border:1px solid #f1f5f9;overflow:hidden}
.card+.card{margin-top:1rem}
.card-header{padding:0.75rem 1.25rem;border-bottom:1px solid #f1f5f9;font-size:0.8rem;font-weight:600;color:#64748b;
  text-transform:uppercase;letter-spacing:0.05em}
.card-body{padding:1.25rem}

/* ── Grid ─────────────────────────────── */
.grid{display:grid;gap:1rem}
.grid-2{grid-template-columns:repeat(2,1fr)}
.grid-3{grid-template-columns:repeat(3,1fr)}
.grid-12{grid-template-columns:repeat(12,1fr)}
.col-4{grid-column:span 4}.col-5{grid-column:span 5}.col-7{grid-column:span 7}.col-8{grid-column:span 8}

/* ── Score Ring (SVG) ─────────────────── */
.score-ring-wrap{text-align:center}
.rating-badge{display:inline-flex;align-items:center;justify-content:center;width:3rem;height:3rem;border-radius:0.75rem;
  color:#fff;font-size:1.3rem;font-weight:800;box-shadow:0 2px 8px rgba(0,0,0,0.15)}

/* ── Veto Alert ───────────────────────── */
.veto-alert{background:#fef2f2;border:1px solid #fecaca;border-radius:0.75rem;padding:1.25rem 1.5rem;margin-bottom:1rem}
.veto-alert h3{color:#b91c1c;font-size:0.9rem;margin-bottom:0.5rem;display:flex;align-items:center;gap:0.5rem}
.veto-alert ul{list-style:none;padding-left:0.25rem}
.veto-alert li{color:#dc2626;font-size:0.85rem;padding:0.2rem 0}
.veto-alert li::before{content:"•";color:#f87171;margin-right:0.5rem}

/* ── Dimension Bars ───────────────────── */
.dim-row{margin-bottom:0.75rem}
.dim-label{display:flex;justify-content:space-between;font-size:0.85rem;margin-bottom:0.3rem}
.dim-label .name{color:#475569;font-weight:500}
.dim-label .val{font-weight:700;color:#1e293b}
.dim-bar{display:flex;height:1.4rem;border-radius:0.5rem;overflow:hidden;background:#f1f5f9;gap:1px}
.dim-bar-seg{height:100%;position:relative;min-width:2px;transition:width 0.3s}
.dim-bar-seg .seg-val{position:absolute;inset:0;display:flex;align-items:center;justify-content:center;
  font-size:0.65rem;font-weight:700;color:#fff;opacity:0;transition:opacity 0.2s}
.dim-bar-seg:hover .seg-val{opacity:1}

/* ── Role Specific ────────────────────── */
.role-section{margin-bottom:1rem}
.role-header{display:flex;align-items:center;justify-content:space-between;margin-bottom:0.4rem}
.role-badge{display:inline-flex;align-items:center;gap:0.4rem}
.role-icon{width:1.3rem;height:1.3rem;border-radius:0.35rem;display:flex;align-items:center;justify-content:center;
  color:#fff;font-size:0.6rem;font-weight:700}
.role-bar{height:0.5rem;border-radius:1rem;background:#f1f5f9;overflow:hidden}
.role-bar-fill{height:100%;border-radius:1rem;transition:width 0.3s}
.role-meta{font-size:0.75rem;color:#94a3b8}
.role-meta span+span{margin-left:0.75rem}

/* ── Scores Table ─────────────────────── */
.scores-table{width:100%;border-collapse:separate;border-spacing:0;font-size:0.85rem}
.scores-table th{background:#f8fafc;color:#64748b;font-weight:600;text-align:center;padding:0.6rem 0.75rem;
  border-bottom:2px solid #e2e8f0}
.scores-table th:first-child{text-align:left}
.scores-table td{padding:0.6rem 0.75rem;border-bottom:1px solid #f1f5f9;text-align:center}
.scores-table td:first-child{text-align:left;font-weight:500;color:#334155}
.scores-table tr:hover td{background:#f8fafc}
.score-cell{font-weight:600}
.score-low{color:#ef4444}.score-mid{color:#f59e0b}.score-high{color:#10b981}

/* ── Role Detail Table ────────────────── */
.role-detail{margin-bottom:1.25rem}
.role-detail h4{font-size:0.9rem;margin-bottom:0.5rem;display:flex;align-items:center;gap:0.5rem}
.rd-grid{display:grid;grid-template-columns:1fr 4rem;gap:0.35rem 0.75rem;font-size:0.85rem}
.rd-dim{color:#475569}.rd-score{font-weight:700;text-align:right}
.rd-bar-wrap{grid-column:1/-1;height:0.35rem;background:#f1f5f9;border-radius:1rem;overflow:hidden;margin-bottom:0.25rem}
.rd-bar-fill{height:100%;border-radius:1rem}

/* ── Priority Items ───────────────────── */
.priority-section{margin-bottom:1rem}
.priority-header{display:flex;align-items:center;gap:0.5rem;padding:0.75rem 1rem;cursor:pointer;user-select:none}
.priority-header .icon{font-size:1rem}
.priority-header .title{font-size:0.9rem;font-weight:600;color:#1e293b}
.priority-header .count{font-size:0.7rem;color:#fff;padding:0.15rem 0.5rem;border-radius:1rem;font-weight:600}
.priority-list{padding:0 1rem 1rem}
.priority-item{display:flex;gap:0.75rem;padding:0.75rem 1rem;background:#f8fafc;border-radius:0.5rem;
  margin-bottom:0.4rem;font-size:0.85rem;color:#334155;line-height:1.5}
.priority-item .num{font-weight:700;color:#94a3b8;flex-shrink:0;width:1.5rem}

/* ── Disputes ─────────────────────────── */
.dispute-card{margin-bottom:1rem}
.dispute-title{font-size:0.9rem;font-weight:600;color:#1e293b;padding:1rem;border-bottom:1px solid #f1f5f9}
.dispute-agents{display:flex;gap:0.35rem;flex-wrap:wrap;padding:0.5rem 1rem}
.dispute-agent-tag{font-size:0.65rem;padding:0.2rem 0.5rem;border-radius:1rem;color:#fff;font-weight:600}
.dispute-views{display:grid;grid-template-columns:repeat(2,1fr);gap:1px;background:#e2e8f0}
.dispute-view{background:#fff;padding:0.75rem 1rem}
.dispute-view .vw-role{font-size:0.75rem;font-weight:600;margin-bottom:0.3rem;display:flex;align-items:center;gap:0.35rem}
.dispute-view .vw-role .dot{width:0.6rem;height:0.6rem;border-radius:0.2rem}
.dispute-view .vw-text{font-size:0.8rem;color:#475569;line-height:1.5}
.dispute-resolution{background:#f8fafc;border-top:1px solid #f1f5f9;padding:1rem;display:flex;gap:0.75rem}
.dispute-resolution .res-badge{width:1.5rem;height:1.5rem;border-radius:0.35rem;background:#d1d5db;display:flex;
  align-items:center;justify-content:center;font-size:0.6rem;font-weight:700;color:#475569;flex-shrink:0}
.dispute-resolution .res-text{font-size:0.85rem;color:#1e293b;line-height:1.5}

/* ── Annotations ──────────────────────── */
.ann-group-title{font-size:0.9rem;font-weight:600;margin:1.5rem 0 0.75rem;display:flex;align-items:center;gap:0.5rem}
.ann-group-title .dot{width:0.6rem;height:0.6rem;border-radius:0.15rem;display:inline-block}
.ann-group-title .cnt{font-size:0.75rem;color:#94a3b8;font-weight:400}
.ann-item{padding:0.75rem 1rem;border-left:3px solid transparent;margin-bottom:0.5rem;background:#fff;
  border-radius:0 0.5rem 0.5rem 0;box-shadow:0 1px 2px rgba(0,0,0,0.04)}
.ann-item .ann-header{display:flex;align-items:center;gap:0.5rem;margin-bottom:0.4rem;flex-wrap:wrap}
.ann-item .ann-role{font-size:0.7rem;padding:0.1rem 0.4rem;border-radius:0.25rem;color:#fff;font-weight:600}
.ann-item .ann-dim{font-size:0.7rem;color:#64748b;background:#f1f5f9;padding:0.1rem 0.4rem;border-radius:0.25rem}
.ann-item .ann-impact{font-size:0.7rem;font-weight:600}
.ann-item .ann-quote{font-size:0.8rem;color:#64748b;background:#f8fafc;padding:0.5rem 0.75rem;border-radius:0.35rem;
  margin:0.4rem 0;border-left:2px solid #e2e8f0;font-style:italic;line-height:1.5}
.ann-item .ann-content{font-size:0.85rem;color:#334155;line-height:1.6}

/* ── Stats Mini Cards ─────────────────── */
.stat-grid{display:grid;grid-template-columns:repeat(2,1fr);gap:0.5rem}
.stat-card{display:flex;align-items:center;gap:0.5rem;background:#f8fafc;border-radius:0.5rem;padding:0.5rem 0.75rem}
.stat-card .stat-dot{width:0.6rem;height:0.6rem;border-radius:0.15rem;flex-shrink:0}
.stat-card .stat-label{font-size:0.8rem;color:#64748b;flex:1}
.stat-card .stat-val{font-size:0.9rem;font-weight:700;color:#334155}

/* ── Radar Chart ──────────────────────── */
.radar-wrap{display:flex;justify-content:center;padding:1rem 0}
.radar-legend{display:flex;flex-wrap:wrap;gap:0.75rem;justify-content:center;margin-top:0.75rem}
.radar-legend-item{display:flex;align-items:center;gap:0.35rem;font-size:0.75rem;color:#64748b}
.radar-legend-item .lg-line{width:1rem;height:2px}

/* ── Producer Comments ────────────────── */
.producer-comments{font-size:0.95rem;color:#334155;line-height:1.8;white-space:pre-line}

/* ── Footer ───────────────────────────── */
.page-footer{text-align:center;padding:2rem 0;font-size:0.75rem;color:#94a3b8;border-top:1px solid #f1f5f9;margin-top:2rem}

/* ── Print ────────────────────────────── */
@media print{
  .tabs{position:static}
  .tab-panel{display:block!important;page-break-inside:avoid}
  .tab-btn{display:none}
  .page-header{-webkit-print-color-adjust:exact;print-color-adjust:exact}
}

/* ── Responsive ───────────────────────── */
@media(max-width:768px){
  .grid-12{grid-template-columns:1fr}
  .col-4,.col-5,.col-7,.col-8{grid-column:span 1}
  .grid-2{grid-template-columns:1fr}
  .header-inner{flex-direction:column;text-align:center}
  .dispute-views{grid-template-columns:1fr}
  .scores-table{font-size:0.78rem}
  .scores-table th,.scores-table td{padding:0.4rem 0.35rem}
}
</style>
</head>
<body>

<div id="app"></div>

<script>
// ── Data ──────────────────────────────────────────────────────────
const DATA = __DATA_JSON__;
const IMAGES = __IMAGES_JSON__;

// ── Constants ─────────────────────────────────────────────────────
const ROLE_LABELS={planner:'策划',client_programmer:'客户端程序',server_programmer:'服务器程序',artist:'美术',tester:'测试',operator:'运营',agent_expert:'Agent专家',producer:'制作人'};
const ROLE_COLORS={planner:'#3B82F6',client_programmer:'#10B981',server_programmer:'#059669',artist:'#8B5CF6',tester:'#F59E0B',operator:'#EF4444',agent_expert:'#06B6D4',producer:'#6B7280'};
const DIM_LABELS={completeness:'完整性',feasibility:'可行性',clarity:'清晰度',risk_control:'风险控制',
  player_experience:'玩家体验',complexity:'复杂度',maintainability:'可维护/迭代性',project_fit:'项目适配度'};
const ANN_TYPE_LABELS={concern:'问题',suggestion:'建议',question:'疑问',approval:'肯定'};
const ANN_TYPE_COLORS={concern:'#EF4444',suggestion:'#3B82F6',question:'#F59E0B',approval:'#10B981'};
const RATING_COLORS={S:'#F59E0B',A:'#10B981',B:'#3B82F6',C:'#F97316',D:'#EF4444'};
const ROLES=['planner','client_programmer','server_programmer','artist','tester','operator','agent_expert'];

// ── Helpers ───────────────────────────────────────────────────────
const h=(tag,attrs,...children)=>{
  const el=document.createElement(tag);
  if(attrs)for(const[k,v]of Object.entries(attrs)){
    if(k==='style'&&typeof v==='object')Object.assign(el.style,v);
    else if(k.startsWith('on'))el.addEventListener(k.slice(2).toLowerCase(),v);
    else if(k==='className')el.className=v;
    else if(k==='innerHTML')el.innerHTML=v;
    else el.setAttribute(k,v);
  }
  for(const c of children){
    if(c==null)continue;
    if(typeof c==='string'||typeof c==='number')el.appendChild(document.createTextNode(String(c)));
    else if(Array.isArray(c))c.forEach(x=>x&&el.appendChild(x));
    else el.appendChild(c);
  }
  return el;
};

function scoreClass(v){return v<=3?'score-low':v<=5?'score-mid':'score-high'}
function fmt(n,d=1){return typeof n==='number'?n.toFixed(d):'-'}
function enabledRoles(){
  const ea=DATA.enabledAgents||ROLES;
  return ROLES.filter(r=>ea.includes(r));
}

// Collect all annotations across all rounds (deduplicated, latest round wins)
function collectAnnotations(){
  const map=new Map();
  for(const round of (DATA.rounds||[])){
    for(const role of ROLES){
      const rd=round.roles[role];
      if(!rd||!rd.annotations)continue;
      for(const a of rd.annotations){
        if(!map.has(a.id))map.set(a.id,{...a,_role:role,_round:round.round});
        else map.set(a.id,{...map.get(a.id),...a,_role:role});
      }
    }
  }
  return Array.from(map.values());
}

// ── Score Ring SVG ────────────────────────────────────────────────
function renderScoreRing(score,rating){
  const color=RATING_COLORS[rating]||'#6B7280';
  const r=72, c=2*Math.PI*r;
  const prog=(score/100)*c;
  return `<svg width="180" height="180" viewBox="0 0 190 190">
    <circle cx="95" cy="95" r="${r}" fill="none" stroke="#F1F5F9" stroke-width="12"/>
    <circle cx="95" cy="95" r="${r}" fill="none" stroke="${color}" stroke-width="12"
      stroke-dasharray="${c}" stroke-dashoffset="${c-prog}" stroke-linecap="round"
      transform="rotate(-90 95 95)"/>
    <text x="95" y="85" text-anchor="middle" fill="${color}" font-size="38" font-weight="800">${score}</text>
    <text x="95" y="108" text-anchor="middle" fill="#94A3B8" font-size="14">/ 100</text>
  </svg>`;
}

// ── Radar Chart SVG ──────────────────────────────────────────────
function renderRadarChart(dimensions){
  const keys=Object.keys(dimensions);
  const n=keys.length;
  if(!n)return '';
  const cx=200,cy=200,maxR=150;
  const roles=enabledRoles();

  function polarXY(i,val){
    const angle=(2*Math.PI*i/n)-Math.PI/2;
    const r=(val/10)*maxR;
    return[cx+r*Math.cos(angle),cy+r*Math.sin(angle)];
  }
  function polyPoints(valFn){
    return keys.map((_,i)=>{const[x,y]=polarXY(i,valFn(i));return`${x},${y}`}).join(' ');
  }

  let svg=`<svg viewBox="0 0 400 400" width="380" height="380" style="max-width:100%">`;
  // Grid rings
  for(let lv=2;lv<=10;lv+=2){
    const pts=keys.map((_,i)=>{const[x,y]=polarXY(i,lv);return`${x},${y}`}).join(' ');
    svg+=`<polygon points="${pts}" fill="none" stroke="#E2E8F0" stroke-width="0.5"/>`;
  }
  // Axis lines
  keys.forEach((_,i)=>{const[x,y]=polarXY(i,10);svg+=`<line x1="${cx}" y1="${cy}" x2="${x}" y2="${y}" stroke="#E2E8F0" stroke-width="0.5"/>`;});
  // Role polygons
  for(const role of roles){
    const pts=polyPoints(i=>dimensions[keys[i]].role_scores[role]||0);
    svg+=`<polygon points="${pts}" fill="${ROLE_COLORS[role]}" fill-opacity="0.06" stroke="${ROLE_COLORS[role]}" stroke-width="1.5" stroke-linejoin="round"/>`;
  }
  // Weighted polygon
  const wPts=polyPoints(i=>dimensions[keys[i]].weighted_score||0);
  svg+=`<polygon points="${wPts}" fill="none" stroke="#1E293B" stroke-width="2.5" stroke-dasharray="5 3" stroke-linejoin="round"/>`;
  // Labels
  keys.forEach((k,i)=>{
    const[x,y]=polarXY(i,11.5);
    const anchor=x<cx-10?'end':x>cx+10?'start':'middle';
    svg+=`<text x="${x}" y="${y}" text-anchor="${anchor}" font-size="11" fill="#64748B" dominant-baseline="middle">${DIM_LABELS[k]||k}</text>`;
  });
  svg+=`</svg>`;

  // Legend
  let legend='<div class="radar-legend">';
  for(const role of roles){
    legend+=`<div class="radar-legend-item"><span class="lg-line" style="background:${ROLE_COLORS[role]}"></span>${ROLE_LABELS[role]}</div>`;
  }
  legend+=`<div class="radar-legend-item"><span class="lg-line" style="background:#1E293B;border-top:1px dashed #1E293B;height:0"></span>加权平均</div>`;
  legend+='</div>';

  return `<div class="radar-wrap">${svg}</div>${legend}`;
}

// ── Build Page ───────────────────────────────────────────────────
function build(){
  const app=document.getElementById('app');
  const scores=DATA.scores||{};
  const verdict=DATA.verdict||{};
  const totalScore=scores.total_score||0;
  const rating=scores.rating||'-';
  const ratingColor=RATING_COLORS[rating]||'#6B7280';
  const docType=DATA.docType||'系统策划';
  const totalRounds=DATA.totalRounds||0;
  const title=DATA.title||'评审报告';
  const reviewTime=DATA.reviewTime?DATA.reviewTime.replace('T',' ').slice(0,19):'';

  // ── Header ──
  const header=h('div',{className:'page-header'},
    h('div',{className:'container'},
      h('div',{className:'header-inner'},
        h('div',{className:'header-meta'},
          h('h1',null,title),
          h('div',{className:'meta-line'},`${docType} | ${totalRounds} 轮评审${reviewTime?' | '+reviewTime:''}`)
        ),
        h('div',{className:'header-score'},
          h('div',{className:'score-ring-wrap',innerHTML:renderScoreRing(totalScore,rating)}),
          h('div',{className:'rating-badge',style:{backgroundColor:ratingColor}},rating)
        )
      )
    )
  );
  app.appendChild(header);

  // ── Tabs ──
  const tabNames=['总览','评分详情','改进建议','批注列表'];
  const tabIds=['dashboard','scores','suggestions','annotations'];
  const tabBar=h('div',{className:'tabs container'});
  tabIds.forEach((id,i)=>{
    const btn=h('button',{className:'tab-btn'+(i===0?' active':''),onClick:()=>switchTab(id)},tabNames[i]);
    btn.dataset.tab=id;
    tabBar.appendChild(btn);
  });
  app.appendChild(tabBar);

  const content=h('div',{className:'container'});
  app.appendChild(content);

  // Tab panels
  const panels={};
  tabIds.forEach((id,i)=>{
    const p=h('div',{className:'tab-panel'+(i===0?' active':'')});
    p.id='panel-'+id;
    panels[id]=p;
    content.appendChild(p);
  });

  function switchTab(id){
    tabBar.querySelectorAll('.tab-btn').forEach(b=>b.classList.toggle('active',b.dataset.tab===id));
    tabIds.forEach(tid=>{panels[tid].classList.toggle('active',tid===id)});
  }

  buildDashboard(panels.dashboard, scores);
  buildScores(panels.scores, scores);
  buildSuggestions(panels.suggestions, verdict);
  buildAnnotations(panels.annotations);

  // Footer
  app.appendChild(h('div',{className:'page-footer container'},
    h('span',null,'由 JudgeDoc AI评审系统 生成 — 仅供内部参考')
  ));
}

// ── Dashboard Panel ──────────────────────────────────────────────
function buildDashboard(panel, scores){
  const dims=scores.common_dimensions||{};
  const roleSp=scores.role_specific||{};
  const vetoTriggered=scores.veto_triggered;
  const vetoReasons=scores.veto_reasons||[];
  const annotations=collectAnnotations();
  const roles=enabledRoles();

  // Veto alert
  if(vetoTriggered&&vetoReasons.length){
    const alert=h('div',{className:'veto-alert'},
      h('h3',null,'⚠ 触发否决线'),
      h('ul',null,vetoReasons.map(r=>h('li',null,r)))
    );
    panel.appendChild(alert);
  }

  const grid=h('div',{className:'grid grid-12'});
  panel.appendChild(grid);

  // Radar chart (col-8)
  const radarCard=h('div',{className:'card col-8'},
    h('div',{className:'card-header'},'通用维度雷达图'),
    h('div',{className:'card-body',innerHTML:renderRadarChart(dims)})
  );
  grid.appendChild(radarCard);

  // Annotation stats (col-4)
  const statsCard=h('div',{className:'card col-4'},
    h('div',{className:'card-header'},'批注统计'),
    h('div',{className:'card-body'})
  );
  grid.appendChild(statsCard);
  buildAnnotationStats(statsCard.querySelector('.card-body'),annotations);

  // Dimension bars (full width)
  const barCard=h('div',{className:'card',style:{gridColumn:'span 12'}},
    h('div',{className:'card-header'},'通用维度得分'),
    h('div',{className:'card-body'})
  );
  grid.appendChild(barCard);
  buildDimBars(barCard.querySelector('.card-body'),dims,roles);

  // Role specific (col-7) + empty space (col-5 for balance)
  const roleCard=h('div',{className:'card col-7'},
    h('div',{className:'card-header'},'角色专属维度'),
    h('div',{className:'card-body'})
  );
  grid.appendChild(roleCard);
  buildRoleSpecific(roleCard.querySelector('.card-body'),roleSp);
}

function buildDimBars(container,dims,roles){
  // Legend
  const legend=h('div',{style:{display:'flex',gap:'1rem',marginBottom:'1rem',flexWrap:'wrap'}});
  roles.forEach(r=>{
    legend.appendChild(h('div',{style:{display:'flex',alignItems:'center',gap:'0.35rem',fontSize:'0.8rem',color:'#64748b'}},
      h('span',{style:{width:'0.6rem',height:'0.6rem',borderRadius:'0.15rem',background:ROLE_COLORS[r],display:'inline-block'}}),
      ROLE_LABELS[r]
    ));
  });
  container.appendChild(legend);

  for(const[key,dim]of Object.entries(dims)){
    const row=h('div',{className:'dim-row'},
      h('div',{className:'dim-label'},
        h('span',{className:'name'},DIM_LABELS[key]||key),
        h('span',{className:'val'},fmt(dim.weighted_score))
      ),
      h('div',{className:'dim-bar'})
    );
    const bar=row.querySelector('.dim-bar');
    roles.forEach(r=>{
      const s=dim.role_scores[r];
      if(s==null)return;
      const w=(s/10/roles.length)*100;
      bar.appendChild(h('div',{className:'dim-bar-seg',style:{width:w+'%',background:ROLE_COLORS[r]}},
        h('span',{className:'seg-val'},String(s))
      ));
    });
    container.appendChild(row);
  }
}

function buildRoleSpecific(container,roleSp){
  for(const[role,data]of Object.entries(roleSp)){
    const color=ROLE_COLORS[role]||'#6B7280';
    const label=ROLE_LABELS[role]||role;
    const barW=(data.avg_score/10)*100;
    const sec=h('div',{className:'role-section'},
      h('div',{className:'role-header'},
        h('div',{className:'role-badge'},
          h('span',{className:'role-icon',style:{background:color}},label[0]),
          h('span',{style:{fontSize:'0.9rem',fontWeight:'500',color:'#334155'}},label)
        ),
        h('div',{className:'role-meta'},
          h('span',null,'权重 '+data.weight_pct+'%'),
          h('span',null,'贡献 '+fmt(data.contribution)+'分'),
          h('span',{style:{fontWeight:'700',color:'#1e293b',fontSize:'0.9rem'}},fmt(data.avg_score))
        )
      ),
      h('div',{className:'role-bar'},h('div',{className:'role-bar-fill',style:{width:barW+'%',background:color}}))
    );
    container.appendChild(sec);
  }
}

function buildAnnotationStats(container,annotations){
  // Total
  const total=h('div',{style:{display:'flex',justifyContent:'space-between',alignItems:'center',marginBottom:'1rem'}},
    h('span',{style:{fontSize:'0.85rem',fontWeight:'600',color:'#475569'}},'批注总数'),
    h('span',{style:{fontSize:'1.5rem',fontWeight:'800',color:'#1e293b'}},String(annotations.length))
  );
  container.appendChild(total);

  // By type
  const byType={};
  const byRole={};
  for(const a of annotations){
    byType[a.type]=(byType[a.type]||0)+1;
    if(a._role)byRole[a._role]=(byRole[a._role]||0)+1;
  }
  const typeGrid=h('div',{className:'stat-grid'});
  for(const[type,label]of Object.entries(ANN_TYPE_LABELS)){
    typeGrid.appendChild(h('div',{className:'stat-card'},
      h('span',{className:'stat-dot',style:{background:ANN_TYPE_COLORS[type]}}),
      h('span',{className:'stat-label'},label),
      h('span',{className:'stat-val'},String(byType[type]||0))
    ));
  }
  container.appendChild(typeGrid);

  // By role
  const roleTitle=h('div',{style:{fontSize:'0.75rem',fontWeight:'500',color:'#94a3b8',margin:'1rem 0 0.5rem'}},'角色分布');
  container.appendChild(roleTitle);
  const maxCount=Math.max(...Object.values(byRole),1);
  for(const role of ROLES){
    const cnt=byRole[role]||0;
    if(!cnt)continue;
    const barW=(cnt/maxCount)*100;
    container.appendChild(h('div',{style:{display:'flex',alignItems:'center',gap:'0.5rem',marginBottom:'0.35rem'}},
      h('span',{style:{fontSize:'0.8rem',color:'#64748b',width:'2rem'}},ROLE_LABELS[role]),
      h('div',{style:{flex:'1',height:'1rem',background:'#f1f5f9',borderRadius:'1rem',overflow:'hidden'}},
        h('div',{style:{height:'100%',width:barW+'%',background:ROLE_COLORS[role],borderRadius:'1rem'}})
      ),
      h('span',{style:{fontSize:'0.8rem',fontWeight:'700',color:'#334155',width:'1.5rem',textAlign:'right'}},String(cnt))
    ));
  }
}

// ── Scores Panel ─────────────────────────────────────────────────
function buildScores(panel, scores){
  const dims=scores.common_dimensions||{};
  const roleSp=scores.role_specific||{};
  const roles=enabledRoles();

  // Common dimensions table
  const card=h('div',{className:'card'},
    h('div',{className:'card-header'},'通用维度评分明细'),
    h('div',{className:'card-body'})
  );
  panel.appendChild(card);
  const tbody=h('tbody');
  for(const[key,dim]of Object.entries(dims)){
    const tr=h('tr',null,h('td',null,DIM_LABELS[key]||key));
    roles.forEach(r=>{
      const s=dim.role_scores[r];
      const cls='score-cell '+scoreClass(s);
      tr.appendChild(h('td',{className:cls},s!=null?String(s):'-'));
    });
    tr.appendChild(h('td',{className:'score-cell',style:{fontWeight:'700'}},fmt(dim.weighted_score)));
    tr.appendChild(h('td',null,dim.weight_pct+'%'));
    tr.appendChild(h('td',{style:{fontWeight:'600'}},fmt(dim.contribution)));
    tbody.appendChild(tr);
  }
  // Summary row
  const totalRow=h('tr',{style:{background:'#f8fafc',fontWeight:'600'}},h('td',null,'合计'));
  roles.forEach(()=>totalRow.appendChild(h('td',null,'')));
  const commonTotal=Object.values(dims).reduce((s,d)=>s+d.contribution,0);
  totalRow.appendChild(h('td',null,''));
  totalRow.appendChild(h('td',null,''));
  totalRow.appendChild(h('td',{style:{fontWeight:'700'}},fmt(commonTotal)));
  tbody.appendChild(totalRow);

  const table=h('table',{className:'scores-table'},
    h('thead',null,h('tr',null,
      h('th',null,'维度'),
      ...roles.map(r=>h('th',{style:{color:ROLE_COLORS[r]}},ROLE_LABELS[r])),
      h('th',null,'加权均分'),
      h('th',null,'权重'),
      h('th',null,'贡献分')
    )),
    tbody
  );
  card.querySelector('.card-body').appendChild(table);

  // Role-specific detail
  const rCard=h('div',{className:'card'},
    h('div',{className:'card-header'},'角色专属维度评分'),
    h('div',{className:'card-body'})
  );
  panel.appendChild(rCard);
  const rBody=rCard.querySelector('.card-body');

  for(const[role,data]of Object.entries(roleSp)){
    const color=ROLE_COLORS[role]||'#6B7280';
    const label=ROLE_LABELS[role]||role;
    const sec=h('div',{className:'role-detail'},
      h('h4',null,
        h('span',{className:'role-icon',style:{background:color,display:'inline-flex'}},label[0]),
        label,
        h('span',{style:{fontSize:'0.8rem',color:'#94a3b8',fontWeight:'400'}},
          ` (均分 ${fmt(data.avg_score)} | 权重 ${data.weight_pct}% | 贡献 ${fmt(data.contribution)})`
        )
      )
    );
    const grid=h('div',{className:'rd-grid'});
    for(const[dim,score]of Object.entries(data.dimensions||{})){
      const cls=scoreClass(score);
      grid.appendChild(h('div',{className:'rd-dim'},DIM_LABELS[dim]||dim));
      grid.appendChild(h('div',{className:'rd-score '+cls},String(score)));
      const barWrap=h('div',{className:'rd-bar-wrap'},
        h('div',{className:'rd-bar-fill',style:{width:(score/10*100)+'%',background:color}})
      );
      grid.appendChild(barWrap);
    }
    sec.appendChild(grid);
    rBody.appendChild(sec);
  }
}

// ── Suggestions Panel ────────────────────────────────────────────
function buildSuggestions(panel, verdict){
  if(!verdict||!Object.keys(verdict).length){
    panel.appendChild(h('div',{style:{textAlign:'center',color:'#94a3b8',padding:'3rem'}},'暂无改进建议'));
    return;
  }

  // Normalize verdict
  const comments=verdict.final_comments||verdict.producer_notes||verdict.one_line_summary||'';
  let mustFix=[],shouldFix=[],optional=[];
  if(verdict.improvement_priorities){
    mustFix=(verdict.improvement_priorities.must_fix||[]).filter(Boolean);
    shouldFix=(verdict.improvement_priorities.should_fix||[]).filter(Boolean);
    optional=(verdict.improvement_priorities.optional||[]).filter(Boolean);
  }
  if(!mustFix.length&&verdict.priority_improvements){
    const pi=verdict.priority_improvements;
    const extract=items=>(items||[]).map(it=>typeof it==='string'?it:it.title?`【${it.title}】${it.detail||''}`:it.detail||String(it));
    mustFix=extract([...(pi.P0_blocker||[]),...(pi.P1_must_fix||[])]);
    shouldFix=extract(pi.P2_should_fix);
    optional=extract(pi.P3_nice_to_have);
  }
  let disputes=[];
  if(verdict.verdicts&&verdict.verdicts.length){
    disputes=verdict.verdicts.map(d=>({
      title:d.dispute||'',agents:d.agents_involved||[],
      views:d.views?Object.entries(d.views):[],resolution:d.verdict||'',reason:d.reason||''}));
  }else if(verdict.dispute_resolutions&&verdict.dispute_resolutions.length){
    disputes=verdict.dispute_resolutions.map(d=>({
      title:d.topic||'',agents:Object.keys(d.agent_positions||{}),
      views:Object.entries(d.agent_positions||{}).map(([k,v])=>[k,typeof v==='string'?v:String(v)]),
      resolution:d.resolution||'',reason:d.impact||''}));
  }

  // Producer comments
  if(comments){
    const card=h('div',{className:'card'},
      h('div',{className:'card-header'},'制作人总评'),
      h('div',{className:'card-body'},h('div',{className:'producer-comments'},comments))
    );
    panel.appendChild(card);
  }

  // Priority sections
  function addPriority(title,items,color,icon){
    if(!items.length)return;
    const card=h('div',{className:'card priority-section'},
      h('div',{className:'priority-header'},
        h('span',{className:'icon'},icon),
        h('span',{className:'title'},title),
        h('span',{className:'count',style:{background:color}},String(items.length))
      ),
      h('div',{className:'priority-list'},
        items.map((item,i)=>h('div',{className:'priority-item'},
          h('span',{className:'num'},String(i+1)+'.'),
          h('span',null,item)
        ))
      )
    );
    panel.appendChild(card);
  }
  addPriority('必须修改',mustFix,'#EF4444','🔴');
  addPriority('强烈建议',shouldFix,'#F59E0B','🟡');
  addPriority('可选优化',optional,'#10B981','🟢');

  // Disputes
  if(disputes.length){
    const sec=h('div',null,
      h('h3',{style:{fontSize:'0.9rem',fontWeight:'600',color:'#475569',margin:'1.5rem 0 0.75rem',display:'flex',alignItems:'center',gap:'0.5rem'}},
        '争议裁决',
        h('span',{style:{fontSize:'0.75rem',color:'#94a3b8',background:'#f1f5f9',padding:'0.1rem 0.5rem',borderRadius:'1rem'}},String(disputes.length))
      )
    );
    for(const d of disputes){
      const card=h('div',{className:'card dispute-card'},
        h('div',{className:'dispute-title'},d.title),
        h('div',{className:'dispute-agents'},
          d.agents.map(a=>h('span',{className:'dispute-agent-tag',style:{background:ROLE_COLORS[a]||'#6B7280'}},ROLE_LABELS[a]||a))
        )
      );
      if(d.views.length){
        const viewsEl=h('div',{className:'dispute-views'});
        for(const[agent,view]of d.views){
          viewsEl.appendChild(h('div',{className:'dispute-view'},
            h('div',{className:'vw-role'},
              h('span',{className:'dot',style:{background:ROLE_COLORS[agent]||'#6B7280'}}),
              ROLE_LABELS[agent]||agent
            ),
            h('div',{className:'vw-text'},view)
          ));
        }
        card.appendChild(viewsEl);
      }
      card.appendChild(h('div',{className:'dispute-resolution'},
        h('div',{className:'res-badge'},'裁'),
        h('div',{className:'res-text'},d.resolution+(d.reason?'\n'+d.reason:''))
      ));
      sec.appendChild(card);
    }
    panel.appendChild(sec);
  }
}

// ── Annotations Panel ────────────────────────────────────────────
function buildAnnotations(panel){
  const annotations=collectAnnotations();
  if(!annotations.length){
    panel.appendChild(h('div',{style:{textAlign:'center',color:'#94a3b8',padding:'3rem'}},'暂无批注'));
    return;
  }

  // Group by type
  const groups={concern:[],suggestion:[],question:[],approval:[]};
  for(const a of annotations)(groups[a.type]||groups.concern).push(a);

  for(const[type,label]of Object.entries(ANN_TYPE_LABELS)){
    const items=groups[type]||[];
    if(!items.length)continue;
    const color=ANN_TYPE_COLORS[type];
    panel.appendChild(h('div',{className:'ann-group-title'},
      h('span',{className:'dot',style:{background:color}}),
      label,
      h('span',{className:'cnt'},'('+items.length+')')
    ));
    for(const a of items){
      const roleColor=ROLE_COLORS[a._role]||'#6B7280';
      const item=h('div',{className:'ann-item',style:{borderLeftColor:color}},
        h('div',{className:'ann-header'},
          h('span',{className:'ann-role',style:{background:roleColor}},ROLE_LABELS[a._role]||a._role||'?'),
          a.dimension?h('span',{className:'ann-dim'},DIM_LABELS[a.dimension]||a.dimension):null,
          a.score_impact?h('span',{className:'ann-impact',style:{color:a.score_impact<0?'#ef4444':'#10b981'}},
            (a.score_impact>0?'+':'')+a.score_impact):null,
          h('span',{style:{fontSize:'0.65rem',color:'#cbd5e1'}},'P'+a.paragraph_index+':S'+a.sentence_index)
        ),
        a.original_text?h('div',{className:'ann-quote'},a.original_text):null,
        h('div',{className:'ann-content'},a.content||'')
      );
      panel.appendChild(item);
    }
  }
}

// ── Init ─────────────────────────────────────────────────────────
build();
</script>
</body>
</html>'''


# ─── CLI：从评审目录直接导出 HTML ────────────────────────────────────────────

def _safe_filename(name: str) -> str:
    return re.sub(r'[\\/:*?"<>|]', "_", name).strip() or "review"


def export_review_html(
    review_dir: Path,
    review_id: str | None = None,
    output: Path | None = None,
    embed_images: bool = True,
) -> Path:
    """从评审目录组装数据并导出自包含 HTML，返回输出文件路径。

    优先用预构建的 React 模板（inject_export_data）；模板缺失时
    回落到轻量静态模板（generate_export_html），保证导出总能产出。
    """
    from review_data import _build_review_response

    review_dir = Path(review_dir).resolve()
    rid = review_id or review_dir.name or "current"
    data = _build_review_response(review_dir, rid)

    try:
        html = inject_export_data(data, embed_images=embed_images, review_dir=review_dir)
    except FileNotFoundError:
        html = generate_export_html(data, embed_images=embed_images, review_dir=review_dir)

    if output is None:
        title = data.get("title") or Path(data.get("docPath", "")).stem or "review"
        output = review_dir / f"{_safe_filename(title)}_评审报告.html"
    output = Path(output)
    output.parent.mkdir(parents=True, exist_ok=True)
    output.write_text(html, encoding="utf-8")
    return output


def main():
    import argparse
    parser = argparse.ArgumentParser(description="导出评审为自包含 HTML 文件")
    parser.add_argument("--review-dir", default=str(Path(__file__).resolve().parent.parent.parent / ".review"),
                        help="评审目录（默认 .review/，也可指向 .reviews/{id}/ 存档）")
    parser.add_argument("--review-id", default=None, help="评审 ID（默认取目录名）")
    parser.add_argument("--output", "-o", default=None, help="输出文件路径（默认 <评审目录>/<标题>_评审报告.html）")
    parser.add_argument("--no-images", action="store_true", help="不内嵌图片")
    args = parser.parse_args()

    out = export_review_html(
        Path(args.review_dir),
        review_id=args.review_id,
        output=Path(args.output) if args.output else None,
        embed_images=not args.no_images,
    )
    print(f"已导出: {out}")


if __name__ == "__main__":
    main()
