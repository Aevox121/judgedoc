"""将当前 .review/ 评审结果存档到 .reviews/{id}/ 目录，并自动导出自包含 HTML 报告。"""
import json
import shutil
import sys
import argparse
from pathlib import Path
from datetime import datetime


PROJECT_ROOT = Path(__file__).resolve().parent.parent.parent.parent.parent
REVIEW_DIR = PROJECT_ROOT / ".review"
REVIEWS_DIR = PROJECT_ROOT / ".reviews"
INDEX_FILE = REVIEWS_DIR / "index.json"


def _read_json(path: Path) -> dict | list | None:
    if not path.exists():
        return None
    return json.loads(path.read_text(encoding="utf-8"))


def _write_json(path: Path, data):
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(data, ensure_ascii=False, indent=2), encoding="utf-8")


def _load_index() -> list[dict]:
    data = _read_json(INDEX_FILE)
    return data if isinstance(data, list) else []


def _generate_id(meta: dict) -> str:
    """从 meta.json 的 start_time 生成时间戳 ID。"""
    start_time = meta.get("start_time", "")
    try:
        dt = datetime.fromisoformat(start_time)
    except (ValueError, TypeError):
        dt = datetime.now()
    return dt.strftime("%Y%m%d_%H%M%S")


def _default_title(meta: dict) -> str:
    """从文档路径生成默认标题。"""
    doc_path = meta.get("doc_path", "")
    if doc_path:
        name = Path(doc_path).stem
        # 去掉常见前缀标记如【xxx】
        import re
        name = re.sub(r"^【[^】]*】", "", name)
        return name.strip() or Path(doc_path).stem
    return "未命名评审"


def archive(title: str | None = None) -> dict:
    """将 .review/ 存档，返回存档条目。"""
    if not REVIEW_DIR.exists():
        print("错误：.review/ 目录不存在", file=sys.stderr)
        sys.exit(1)

    meta = _read_json(REVIEW_DIR / "meta.json") or {}
    scores = _read_json(REVIEW_DIR / "calculated_scores.json")

    review_id = _generate_id(meta)

    # 避免 ID 冲突
    target = REVIEWS_DIR / review_id
    suffix = 1
    while target.exists():
        review_id = f"{_generate_id(meta)}_{suffix}"
        target = REVIEWS_DIR / review_id
        suffix += 1

    # 复制目录
    shutil.copytree(REVIEW_DIR, target)

    # 构建索引条目
    entry = {
        "id": review_id,
        "title": title or _default_title(meta),
        "doc_path": meta.get("doc_path", ""),
        "doc_type": meta.get("doc_type", "系统策划"),
        "rating": scores.get("rating") if scores else None,
        "total_score": scores.get("total_score") if scores else None,
        "total_rounds": int(scores.get("last_round", "r1").replace("r", "")) if scores else 0,
        "veto_triggered": scores.get("veto_triggered", False) if scores else False,
        "created_at": meta.get("start_time", datetime.now().isoformat()),
        "archived_at": datetime.now().isoformat(),
    }

    # 将 archive_meta 也写入存档目录
    _write_json(target / "archive_meta.json", entry)

    # 自动导出自包含 HTML 报告到存档目录（导出失败不阻断存档）
    try:
        html_path = _export_html(target, review_id, entry["title"])
        entry["export_html"] = html_path.name
        _write_json(target / "archive_meta.json", entry)
    except Exception as e:
        print(f"警告：HTML 导出失败（存档不受影响）: {e}", file=sys.stderr)

    # 更新全局索引
    index = _load_index()
    # 如果同 ID 已存在，替换
    index = [e for e in index if e["id"] != review_id]
    index.insert(0, entry)
    _write_json(INDEX_FILE, index)

    return entry


def _export_html(review_dir: Path, review_id: str, title: str) -> Path:
    """调用 web/server/export_html.py 导出自包含 HTML 到存档目录。"""
    server_dir = PROJECT_ROOT / "web" / "server"
    sys.path.insert(0, str(server_dir))
    try:
        from export_html import export_review_html, _safe_filename
        output = review_dir / f"{_safe_filename(title)}_评审报告.html"
        return export_review_html(review_dir, review_id=review_id, output=output)
    finally:
        sys.path.remove(str(server_dir))


def main():
    parser = argparse.ArgumentParser(description="存档当前评审结果")
    parser.add_argument("--title", "-t", help="评审标题（AI生成或手动指定）")
    args = parser.parse_args()

    entry = archive(title=args.title)
    print(f"已存档: [{entry['id']}] {entry['title']}")
    if entry.get("rating"):
        print(f"  评分: {entry['total_score']} ({entry['rating']})")
    if entry.get("export_html"):
        print(f"  HTML报告: {REVIEWS_DIR / entry['id'] / entry['export_html']}")


if __name__ == "__main__":
    main()
