"""评审数据后端服务 — 支持多评审存档与多团队，读取 .review/ 和 .reviews/ 目录。

数据组装与归一化逻辑在 review_data.py（无 FastAPI 依赖，与 CLI 导出共用）。
"""
import json
from pathlib import Path
from datetime import datetime
from urllib.parse import quote

from fastapi import FastAPI, HTTPException, Query, Body
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, HTMLResponse

from export_html import generate_export_html, inject_export_data
from review_data import (
    PROJECT_ROOT, REVIEW_DIR, REVIEWS_DIR,
    GAME_ROLES, INTERNET_ROLES, ALL_ROLES, TEAM_ROLES, ROLES,
    _get_team_roles, _read_json, _normalize_role_data,
    _infer_status, _build_review_response, _build_review_summary,
)

app = FastAPI(title="JudgeDoc Review API")
app.add_middleware(CORSMiddleware, allow_origins=["*"], allow_methods=["*"], allow_headers=["*"])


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
