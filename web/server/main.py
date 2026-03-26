"""评审数据后端服务 — 支持多评审存档与多团队，读取 .review/ 和 .reviews/ 目录。"""
import json
import re
from pathlib import Path
from datetime import datetime
from urllib.parse import quote

from fastapi import FastAPI, HTTPException, Query, Body
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, HTMLResponse

from export_html import generate_export_html, inject_export_data

app = FastAPI(title="JudgeDoc Review API")
app.add_middleware(CORSMiddleware, allow_origins=["*"], allow_methods=["*"], allow_headers=["*"])

PROJECT_ROOT = Path(__file__).resolve().parent.parent.parent
REVIEW_DIR = PROJECT_ROOT / ".review"       # 当前活跃评审
REVIEWS_DIR = PROJECT_ROOT / ".reviews"     # 存档目录

GAME_ROLES = ["planner", "client_programmer", "server_programmer", "artist", "tester", "operator", "agent_expert"]
INTERNET_ROLES = ["product_manager", "developer", "qa", "marketing", "agent_expert"]
ALL_ROLES = list(set(GAME_ROLES + INTERNET_ROLES))
TEAM_ROLES = {"game": GAME_ROLES, "internet": INTERNET_ROLES}
ROLES = GAME_ROLES  # backward compat


def _get_team_roles(review_dir: Path) -> tuple[str, list[str]]:
    """Read team from meta.json and return (team_id, roles_list)."""
    meta = _read_json(review_dir / "meta.json") or {}
    team_id = meta.get("team", "game")
    return team_id, TEAM_ROLES.get(team_id, GAME_ROLES)


# ─── 路径解析 ───────────────────────────────────────────────

def _resolve_review_dir(review_id: str) -> Path:
    """将 review_id 解析为实际目录路径。"""
    if review_id == "current":
        if not REVIEW_DIR.exists():
            raise HTTPException(404, "No active review")
        return REVIEW_DIR
    path = REVIEWS_DIR / review_id
    if not path.exists():
        raise HTTPException(404, f"Review '{review_id}' not found")
    return path


# ─── 通用工具 ───────────────────────────────────────────────

def _read_json(path: Path) -> dict | list | None:
    if not path.exists():
        return None
    try:
        return json.loads(path.read_text(encoding="utf-8"))
    except json.JSONDecodeError:
        return None


def _strip_formatting(text: str) -> str:
    text = re.sub(r'\*\*|__', '', text)
    text = re.sub(r'^[-*+]\s*', '', text, flags=re.MULTILINE)
    text = re.sub(r'^#+\s*', '', text, flags=re.MULTILINE)
    text = re.sub(r'[>\s]+', '', text)
    return text


def _text_similarity(query: str, target: str) -> float:
    if not query or not target:
        return 0.0
    if query in target:
        return 1.0
    if target in query:
        return len(target) / len(query)
    n = 3
    if len(query) < n:
        return 1.0 if query in target else 0.0
    q_ngrams = set(query[i:i+n] for i in range(len(query) - n + 1))
    t_ngrams = set(target[i:i+n] for i in range(len(target) - n + 1))
    if not q_ngrams:
        return 0.0
    return len(q_ngrams & t_ngrams) / len(q_ngrams)


def _best_sentence(stripped_orig: str, stripped_sents: list[str]) -> int:
    if not stripped_sents:
        return 0
    best_si = 0
    best_score = 0.0
    for si, s_sent in enumerate(stripped_sents):
        if not s_sent:
            continue
        score = _text_similarity(stripped_orig, s_sent)
        if score > best_score:
            best_score = score
            best_si = si
    return best_si


def _remap_annotation_indices(annotations: list[dict], review_dir: Path) -> list[dict]:
    doc = _read_json(review_dir / "parsed_doc.json")
    if not doc or not annotations:
        return annotations

    paragraphs = doc.get("paragraphs", [])
    if not paragraphs:
        return annotations

    stripped_paragraphs = []
    for para in paragraphs:
        stripped = _strip_formatting(para.get("content", ""))
        stripped_sents = [_strip_formatting(s) for s in para.get("sentences", [])]
        stripped_paragraphs.append((stripped, stripped_sents))

    for ann in annotations:
        orig = ann.get("original_text", "")
        if not orig or len(orig) < 2:
            continue

        stripped_orig = _strip_formatting(orig)
        if len(stripped_orig) < 2:
            continue

        cur_pi = ann.get("paragraph_index", -1)
        if 0 <= cur_pi < len(paragraphs):
            cur_score = _text_similarity(stripped_orig, stripped_paragraphs[cur_pi][0])
            if cur_score >= 0.6:
                ann["sentence_index"] = _best_sentence(stripped_orig, stripped_paragraphs[cur_pi][1])
                continue

        best_idx = -1
        best_score = 0.0
        for idx, (s_content, _) in enumerate(stripped_paragraphs):
            score = _text_similarity(stripped_orig, s_content)
            if score > best_score:
                best_score = score
                best_idx = idx

        if best_score >= 0.25 and best_idx >= 0:
            para = paragraphs[best_idx]
            ann["paragraph_index"] = para["index"]
            ann["sentence_index"] = _best_sentence(stripped_orig, stripped_paragraphs[best_idx][1])

    return annotations


def _normalize_role_data(data: dict, review_dir: Path) -> dict:
    if "role_scores_r2" in data and "role_scores" not in data:
        data["role_scores"] = data.pop("role_scores_r2")
    elif "role_scores_r2" in data:
        for k, v in data.pop("role_scores_r2").items():
            data["role_scores"][k] = v

    for dim, entry in data.get("role_scores", {}).items():
        if isinstance(entry, dict) and "note" in entry and "evidence" not in entry:
            entry["evidence"] = entry.pop("note")
            entry.setdefault("suggestion", "")

    for ann in data.get("annotations", []):
        # Normalize variant annotation formats to standard schema
        # Variant 1 (tester): target.index -> paragraph_index, quote -> original_text, etc.
        if "target" in ann and isinstance(ann["target"], dict):
            if "paragraph_index" not in ann:
                ann["paragraph_index"] = ann["target"].get("index", 0)
            if "sentence_index" not in ann:
                ann["sentence_index"] = ann["target"].get("sentence_index", 0)
            del ann["target"]
        # Variant 2 (artist): target_index -> paragraph_index, target_sentence -> sentence_index
        if "target_index" in ann and "paragraph_index" not in ann:
            ann["paragraph_index"] = ann.pop("target_index")
        if "target_sentence" in ann and "sentence_index" not in ann:
            ann["sentence_index"] = ann.pop("target_sentence")
        # quote -> original_text
        if "quote" in ann and "original_text" not in ann:
            ann["original_text"] = ann.pop("quote")
        # comment -> content
        if "comment" in ann and "content" not in ann:
            ann["content"] = ann.pop("comment")
        # category -> dimension
        if "category" in ann and "dimension" not in ann:
            ann["dimension"] = ann.pop("category")
        # severity -> type (map severity values to standard type values)
        if "severity" in ann and "type" not in ann:
            severity_map = {"critical": "concern", "major": "concern", "minor": "suggestion"}
            ann["type"] = severity_map.get(ann["severity"], "concern")
        # Normalize type values: problem/issue -> concern
        if ann.get("type") in ("problem", "issue"):
            ann["type"] = "concern"
        # Ensure defaults
        ann.setdefault("paragraph_index", 0)
        ann.setdefault("sentence_index", 0)
        ann.setdefault("original_text", "")
        ann.setdefault("content", "")
        ann.setdefault("suggestion", "")
        ann.setdefault("dimension", "")
        ann.setdefault("score_impact", 0)

        si = ann.get("score_impact", 0)
        if isinstance(si, dict):
            ann["score_impact"] = round(sum(si.values()), 2)

    for reply in data.get("replies", []):
        if "target_annotation_id" in reply and "target_id" not in reply:
            reply["target_id"] = reply.pop("target_annotation_id")
        if "action" in reply and "type" not in reply:
            reply["type"] = reply.pop("action")
        if reply.get("type") == "partially_agree":
            reply["type"] = "agree"

    if "annotations" in data:
        _remap_annotation_indices(data["annotations"], review_dir)

    return data


def _normalize_verdict(data: dict | None) -> dict | None:
    if not data:
        return data

    if all(k in data for k in ("verdicts", "improvement_priorities", "final_comments")):
        return data

    verdicts = []
    for dr in data.get("dispute_resolutions", []):
        agents = list(dr.get("agent_positions", {}).keys())
        views = {}
        for agent, pos in dr.get("agent_positions", {}).items():
            views[agent] = pos if isinstance(pos, str) else str(pos)
        verdicts.append({
            "dispute": dr.get("topic", ""),
            "agents_involved": agents,
            "views": views,
            "verdict": dr.get("resolution", ""),
            "reason": dr.get("impact", ""),
        })

    pi = data.get("priority_improvements", {})
    def extract_items(items: list) -> list[str]:
        result = []
        for item in items:
            if isinstance(item, str):
                result.append(item)
            elif isinstance(item, dict):
                title = item.get("title", "")
                detail = item.get("detail", "")
                result.append(f"【{title}】{detail}" if title else detail)
        return result

    must_fix = extract_items(pi.get("P0_blocker", []) + pi.get("P1_must_fix", []))
    should_fix = extract_items(pi.get("P2_should_fix", []))
    optional = extract_items(pi.get("P3_nice_to_have", []))

    return {
        "role": "producer",
        "verdicts": verdicts,
        "score_adjustments": data.get("score_adjustments", {}),
        "final_comments": data.get("producer_notes", data.get("one_line_summary", "")),
        "improvement_priorities": {
            "must_fix": must_fix,
            "should_fix": should_fix,
            "optional": optional,
        },
    }


# ─── 数据构建 ───────────────────────────────────────────────

def _get_round_dirs(review_dir: Path) -> list[Path]:
    if not review_dir.exists():
        return []
    dirs = [d for d in review_dir.iterdir()
            if d.is_dir() and d.name.startswith("r") and d.name[1:].isdigit()]
    return sorted(dirs, key=lambda d: int(d.name[1:]))


def _infer_status(review_dir: Path) -> dict:
    has_parsed = (review_dir / "parsed_doc.json").exists()
    has_scores = (review_dir / "calculated_scores.json").exists()
    has_verdict = (review_dir / "producer_verdict.json").exists()
    has_report = (review_dir / "report.md").exists()
    round_dirs = _get_round_dirs(review_dir)

    if has_report:
        phase = "completed"
    elif has_verdict:
        phase = "generating"
    elif has_scores:
        phase = "producing"
    elif not has_parsed:
        phase = "parsing"
    else:
        phase = "reviewing"

    current_round = len(round_dirs) if round_dirs else 1
    current_dir = review_dir / f"r{current_round}"

    meta = _read_json(review_dir / "meta.json") or {}
    team_id = meta.get("team", "game")
    team_roles = TEAM_ROLES.get(team_id, GAME_ROLES)
    enabled_agents = meta.get("enabled_agents", team_roles)

    agent_status = {}
    for role in team_roles:
        if role not in enabled_agents:
            agent_status[role] = {"role": role, "state": "disabled"}
            continue
        role_file = current_dir / f"{role}.json"
        if role_file.exists():
            data = _read_json(role_file)
            annotations = data.get("annotations", []) if data else []
            common = data.get("common_scores", {}) if data else {}
            role_sc = data.get("role_scores", {}) if data else {}
            c_scores = [v.get("score", 0) for v in common.values() if isinstance(v, dict)]
            r_scores = [v.get("score", 0) for v in role_sc.values() if isinstance(v, dict)]
            agent_status[role] = {
                "role": role,
                "state": "completed",
                "annotationCount": len(annotations),
                "commonScoreAvg": round(sum(c_scores) / len(c_scores), 2) if c_scores else 0,
                "roleScoreAvg": round(sum(r_scores) / len(r_scores), 2) if r_scores else 0,
                "summary": data.get("summary", "") if data else "",
            }
        elif current_dir.exists():
            agent_status[role] = {"role": role, "state": "running"}
        else:
            agent_status[role] = {"role": role, "state": "pending"}

    if phase == "reviewing":
        all_done = all(s.get("state") in ("completed", "disabled") for s in agent_status.values())
        if all_done:
            phase = "converging"

    convergence_log = _read_json(review_dir / "convergence_log.json") or []

    return {
        "phase": phase,
        "currentRound": current_round,
        "maxRounds": meta.get("max_rounds", 4),
        "agentStatus": agent_status,
        "convergenceLog": convergence_log,
        "startTime": meta.get("start_time", ""),
        "lastUpdate": datetime.now().isoformat(),
    }


def _build_rounds(review_dir: Path) -> list[dict]:
    _, team_roles = _get_team_roles(review_dir)
    rounds = []
    for rd in _get_round_dirs(review_dir):
        round_num = int(rd.name[1:])
        roles_data = {}
        for role in team_roles:
            data = _read_json(rd / f"{role}.json")
            if data:
                roles_data[role] = _normalize_role_data(data, review_dir)
        rounds.append({"round": round_num, "roles": roles_data})
    return rounds


def _build_review_response(review_dir: Path, review_id: str) -> dict:
    parsed = _read_json(review_dir / "parsed_doc.json")
    scores = _read_json(review_dir / "calculated_scores.json")
    verdict = _normalize_verdict(_read_json(review_dir / "producer_verdict.json"))
    rounds = _build_rounds(review_dir)
    status = _infer_status(review_dir)

    meta = _read_json(review_dir / "meta.json") or {}
    archive_meta = _read_json(review_dir / "archive_meta.json") or {}

    doc_path = meta.get("doc_path") or (parsed.get("source", "") if parsed else "")
    doc_type = meta.get("doc_type") or (scores.get("doc_type", "系统策划") if scores else "系统策划")
    team_id = meta.get("team", "game")
    team_roles = TEAM_ROLES.get(team_id, GAME_ROLES)
    enabled_agents = meta.get("enabled_agents", team_roles)
    title = archive_meta.get("title", "")

    image_descriptions = _read_json(review_dir / "image_descriptions.json") or {}
    figma_data_raw = _read_json(review_dir / "figma" / "figma_data.json")
    figma_items = figma_data_raw.get("figma_items", []) if figma_data_raw else []
    human_comments = _read_json(review_dir / "human_comments.json") or []

    return {
        "id": review_id,
        "title": title,
        "docPath": doc_path,
        "docType": doc_type,
        "team": team_id,
        "reviewTime": meta.get("start_time", status["lastUpdate"]),
        "totalRounds": len(rounds),
        "parsedDoc": parsed,
        "scores": scores,
        "verdict": verdict,
        "rounds": rounds,
        "status": status,
        "imageDescriptions": image_descriptions,
        "enabledAgents": enabled_agents,
        "figmaData": figma_items,
        "humanComments": human_comments,
    }


# ─── 评审列表 ───────────────────────────────────────────────

def _build_review_summary(review_dir: Path, review_id: str) -> dict:
    """构建评审摘要（用于列表展示，不加载完整数据）。"""
    meta = _read_json(review_dir / "meta.json") or {}
    scores = _read_json(review_dir / "calculated_scores.json")
    archive_meta = _read_json(review_dir / "archive_meta.json") or {}

    doc_path = meta.get("doc_path", "")
    # 从文件名生成默认标题
    default_title = Path(doc_path).stem if doc_path else "未命名评审"

    round_dirs = _get_round_dirs(review_dir)
    has_report = (review_dir / "report.md").exists()

    return {
        "id": review_id,
        "title": archive_meta.get("title", default_title),
        "docPath": doc_path,
        "docType": meta.get("doc_type", "系统策划"),
        "team": meta.get("team", "game"),
        "rating": scores.get("rating") if scores else None,
        "totalScore": scores.get("total_score") if scores else None,
        "totalRounds": len(round_dirs),
        "vetoTriggered": scores.get("veto_triggered", False) if scores else False,
        "createdAt": meta.get("start_time", ""),
        "phase": "completed" if has_report else "reviewing",
    }


@app.get("/api/teams")
def list_teams():
    """返回所有可用团队配置。"""
    teams_file = PROJECT_ROOT / ".claude" / "skills" / "review-doc" / "config" / "teams.json"
    data = _read_json(teams_file) or {}
    return data


@app.get("/api/reviews")
def list_reviews():
    """列出所有评审（当前 + 存档）。"""
    reviews = []

    # 当前活跃评审
    if REVIEW_DIR.exists() and (REVIEW_DIR / "meta.json").exists():
        reviews.append(_build_review_summary(REVIEW_DIR, "current"))

    # 存档评审
    if REVIEWS_DIR.exists():
        for d in sorted(REVIEWS_DIR.iterdir(), reverse=True):
            if d.is_dir() and (d / "meta.json").exists():
                reviews.append(_build_review_summary(d, d.name))

    return reviews


# ─── 评审详情 (参数化 review_id) ────────────────────────────

@app.get("/api/reviews/{review_id}")
def get_review(review_id: str):
    review_dir = _resolve_review_dir(review_id)
    return _build_review_response(review_dir, review_id)


@app.get("/api/reviews/{review_id}/status")
def get_status(review_id: str):
    review_dir = _resolve_review_dir(review_id)
    return _infer_status(review_dir)


@app.get("/api/reviews/{review_id}/rounds/{round_num}")
def get_round(review_id: str, round_num: int):
    review_dir = _resolve_review_dir(review_id)
    rd = review_dir / f"r{round_num}"
    if not rd.exists():
        raise HTTPException(404, f"Round {round_num} not found")
    _, team_roles = _get_team_roles(review_dir)
    roles_data = {}
    for role in team_roles:
        data = _read_json(rd / f"{role}.json")
        if data:
            roles_data[role] = data
    return {"round": round_num, "roles": roles_data}


@app.get("/api/reviews/{review_id}/rounds/{round_num}/{role}")
def get_round_role(review_id: str, round_num: int, role: str):
    review_dir = _resolve_review_dir(review_id)
    f = review_dir / f"r{round_num}" / f"{role}.json"
    if not f.exists():
        raise HTTPException(404, f"Round {round_num} / {role} not found")
    data = _read_json(f)
    return _normalize_role_data(data, review_dir) if data else data


@app.get("/api/reviews/{review_id}/document")
def get_document(review_id: str):
    review_dir = _resolve_review_dir(review_id)
    parsed = _read_json(review_dir / "parsed_doc.json")
    if not parsed:
        raise HTTPException(404, "parsed_doc.json not found")
    source = parsed.get("source", "")
    doc_path = PROJECT_ROOT / source
    if doc_path.exists():
        return {"source": source, "content": doc_path.read_text(encoding="utf-8")}
    return {"source": source, "content": ""}


@app.get("/api/reviews/{review_id}/images/{filename}")
def get_image(review_id: str, filename: str):
    review_dir = _resolve_review_dir(review_id)
    safe_name = Path(filename).name
    image_path = review_dir / "images" / safe_name
    if not image_path.exists():
        raise HTTPException(404, f"Image {safe_name} not found")
    return FileResponse(image_path)


@app.get("/api/reviews/{review_id}/figma/{filename}")
def get_figma_image(review_id: str, filename: str):
    review_dir = _resolve_review_dir(review_id)
    safe_name = Path(filename).name
    image_path = review_dir / "figma" / safe_name
    if not image_path.exists():
        raise HTTPException(404, f"Figma image {safe_name} not found")
    return FileResponse(image_path)


@app.get("/api/reviews/{review_id}/report")
def get_report(review_id: str):
    review_dir = _resolve_review_dir(review_id)
    report_path = review_dir / "report.md"
    if not report_path.exists():
        raise HTTPException(404, "report.md not found")
    return {"content": report_path.read_text(encoding="utf-8")}


@app.get("/api/reviews/{review_id}/export")
def export_review(review_id: str, images: bool = True):
    """导出评审为自包含 HTML 文件。"""
    review_dir = _resolve_review_dir(review_id)
    data = _build_review_response(review_dir, review_id)
    html = inject_export_data(data, embed_images=images, review_dir=review_dir)
    title = data.get("title") or Path(data.get("docPath", "")).stem or "review"
    filename = f"{title}_评审报告.html"
    encoded = quote(filename)
    return HTMLResponse(
        content=html,
        headers={
            "Content-Disposition": f"attachment; filename*=UTF-8''{encoded}",
        },
    )


@app.get("/api/reviews/{review_id}/meta")
def get_meta(review_id: str):
    review_dir = _resolve_review_dir(review_id)
    meta = _read_json(review_dir / "meta.json")
    if not meta:
        raise HTTPException(404, "meta.json not found")
    return meta


@app.get("/api/reviews/{review_id}/errors")
def get_errors(review_id: str):
    review_dir = _resolve_review_dir(review_id)
    errors = _read_json(review_dir / "errors.json")
    return errors or []


# ─── 人类评论 ─────────────────────────────────────────────

def _comments_path(review_dir: Path) -> Path:
    return review_dir / "human_comments.json"


def _load_comments(review_dir: Path) -> list[dict]:
    return _read_json(_comments_path(review_dir)) or []


def _save_comments(review_dir: Path, comments: list[dict]):
    _comments_path(review_dir).write_text(
        json.dumps(comments, ensure_ascii=False, indent=2), encoding="utf-8"
    )


@app.get("/api/reviews/{review_id}/comments")
def get_comments(review_id: str):
    review_dir = _resolve_review_dir(review_id)
    return _load_comments(review_dir)


@app.post("/api/reviews/{review_id}/comments")
def add_comment(review_id: str, body: dict = Body(...)):
    review_dir = _resolve_review_dir(review_id)
    comments = _load_comments(review_dir)
    comment = {
        "id": f"hc-{datetime.now().strftime('%Y%m%d%H%M%S')}-{len(comments)}",
        "annotation_id": body.get("annotation_id", ""),
        "content": body.get("content", "").strip(),
        "author": body.get("author", "评审者").strip() or "评审者",
        "created_at": datetime.now().isoformat(),
    }
    if not comment["content"]:
        raise HTTPException(400, "Comment content is required")
    if not comment["annotation_id"]:
        raise HTTPException(400, "annotation_id is required")
    comments.append(comment)
    _save_comments(review_dir, comments)
    return comment


@app.delete("/api/reviews/{review_id}/comments/{comment_id}")
def delete_comment(review_id: str, comment_id: str):
    review_dir = _resolve_review_dir(review_id)
    comments = _load_comments(review_dir)
    new_comments = [c for c in comments if c.get("id") != comment_id]
    if len(new_comments) == len(comments):
        raise HTTPException(404, f"Comment '{comment_id}' not found")
    _save_comments(review_dir, new_comments)
    return {"ok": True}


if __name__ == "__main__":
    import uvicorn
    uvicorn.run("main:app", host="0.0.0.0", port=8001, reload=True)
