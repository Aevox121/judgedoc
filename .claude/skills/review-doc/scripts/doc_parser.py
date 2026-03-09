"""文档解析脚本：将Markdown/Word文档解析为结构化的段落+句子索引。"""
import json
import re
import sys
import argparse
from pathlib import Path

# Figma URL 正则：匹配 file/design/proto/board 格式，提取 file_key 和可选 node-id
FIGMA_URL_RE = re.compile(
    r'https?://(?:www\.)?figma\.com/'
    r'(?:file|design|proto|board)/'
    r'([0-9a-zA-Z]{22,128})'          # group 1: file_key
    r'(?:/([^?\s)]*?))?'              # group 2: optional file_name
    r'(?:\?[^)\s]*?node-id=([0-9]+-[0-9]+))?'  # group 3: optional node_id
)


def _extract_figma_links(text: str) -> list[dict]:
    """从文本中提取所有 Figma 链接及其元信息。"""
    results = []
    for m in FIGMA_URL_RE.finditer(text):
        results.append({
            "url": m.group(0),
            "file_key": m.group(1),
            "file_name": m.group(2) or "",
            "node_id": m.group(3) or "",
        })
    return results


def _split_sentences(content: str) -> list[str]:
    """按句号、感叹号、问号分割句子。"""
    sentences = re.split(r"(?<=[。！？.!?])\s*", content)
    return [s.strip() for s in sentences if s.strip()]


def _parse_markdown(doc_path: str) -> list[dict]:
    """解析Markdown文档为段落列表。"""
    text = Path(doc_path).read_text(encoding="utf-8")
    lines = text.split("\n")

    paragraphs = []
    current_para = {"type": "text", "lines": [], "heading_level": 0}

    for line in lines:
        stripped = line.strip()

        # 空行分段
        if not stripped:
            if current_para["lines"]:
                paragraphs.append(current_para)
                current_para = {"type": "text", "lines": [], "heading_level": 0}
            continue

        # 标题检测
        heading_match = re.match(r"^(#{1,6})\s+(.+)$", stripped)
        if heading_match:
            if current_para["lines"]:
                paragraphs.append(current_para)
            paragraphs.append({
                "type": "heading",
                "lines": [stripped],
                "heading_level": len(heading_match.group(1)),
            })
            current_para = {"type": "text", "lines": [], "heading_level": 0}
            continue

        # 表格行
        if stripped.startswith("|"):
            current_para["type"] = "table"
            current_para["lines"].append(stripped)
            continue

        # Figma 链接检测：包含 Figma URL 的行独立为 figma 段落
        figma_links = _extract_figma_links(stripped)
        if figma_links:
            if current_para["lines"]:
                paragraphs.append(current_para)
                current_para = {"type": "text", "lines": [], "heading_level": 0}
            for link in figma_links:
                paragraphs.append({
                    "type": "figma",
                    "lines": [link["url"]],
                    "heading_level": 0,
                    "figma_meta": link,
                })
            # 去除 Figma URL 后如有剩余文本，保留为普通段落
            remaining = stripped
            for link in figma_links:
                remaining = remaining.replace(link["url"], "").strip()
            if remaining:
                current_para["lines"].append(remaining)
            continue

        # 列表项
        if re.match(r"^[-*+]\s|^\d+\.\s", stripped):
            current_para["type"] = "list"

        current_para["lines"].append(stripped)

    if current_para["lines"]:
        paragraphs.append(current_para)

    return paragraphs


def _para_text_no_strike(para) -> str:
    """提取段落文本，跳过删除线（strikethrough）内容。

    直接遍历XML中所有<w:r>元素（包括<w:hyperlink>内部的），
    检查<w:rPr>中是否包含<w:strike>或<w:dstrike>标记。
    """
    NS_W = "http://schemas.openxmlformats.org/wordprocessingml/2006/main"
    W = "{%s}" % NS_W
    parts = []
    for r_elem in para._element.iter(W + "r"):
        rPr = r_elem.find(W + "rPr")
        is_strike = False
        if rPr is not None:
            for tag in ("strike", "dstrike"):
                el = rPr.find(W + tag)
                if el is not None:
                    val = el.get(W + "val", "true")
                    if val not in ("false", "0"):
                        is_strike = True
                        break
        if is_strike:
            continue
        for t_elem in r_elem.findall(W + "t"):
            if t_elem.text:
                parts.append(t_elem.text)
    return "".join(parts).strip()


def _parse_docx(doc_path: str, images_dir: str | None = None) -> list[dict]:
    """解析Word文档(.docx)为段落列表，支持图片提取，过滤删除线内容。"""
    from docx import Document

    doc = Document(doc_path)
    paragraphs = []
    image_counter = 0

    # XML namespace for finding embedded images
    NS_A = "http://schemas.openxmlformats.org/drawingml/2006/main"
    NS_R = "http://schemas.openxmlformats.org/officeDocument/2006/relationships"
    nsmap = {"a": NS_A, "r": NS_R}

    # Build element-to-object maps for document-order iteration
    para_map = {id(p._element): p for p in doc.paragraphs}
    table_map = {id(t._element): t for t in doc.tables}

    if images_dir:
        Path(images_dir).mkdir(parents=True, exist_ok=True)

    for child in doc.element.body:
        tag = child.tag.split("}")[-1] if "}" in child.tag else child.tag

        if tag == "p":
            para = para_map.get(id(child))
            if not para:
                continue

            text = _para_text_no_strike(para)

            # Extract images from this paragraph
            blips = child.findall(".//" + f"{{{NS_A}}}blip")
            if blips and images_dir:
                for blip in blips:
                    rId = blip.get(f"{{{NS_R}}}embed")
                    if not rId:
                        continue
                    try:
                        rel = doc.part.rels[rId]
                        image_part = rel.target_part
                        ext = Path(str(image_part.partname)).suffix
                        image_counter += 1
                        filename = f"image_{image_counter:03d}{ext}"
                        filepath = Path(images_dir) / filename
                        filepath.write_bytes(image_part.blob)
                        paragraphs.append({
                            "type": "image",
                            "lines": [filename],
                            "heading_level": 0,
                        })
                    except (KeyError, AttributeError):
                        pass

            # Extract Figma links from paragraph text and hyperlinks
            figma_links = _extract_figma_links(text)
            # Also check hyperlink relationships for Figma URLs
            NS_W = "http://schemas.openxmlformats.org/wordprocessingml/2006/main"
            for hl_elem in child.findall(f"{{{NS_W}}}hyperlink"):
                hl_rId = hl_elem.get(f"{{{NS_R}}}id")
                if hl_rId:
                    try:
                        hl_url = doc.part.rels[hl_rId].target_ref
                        for fl in _extract_figma_links(hl_url):
                            if not any(f["url"] == fl["url"] for f in figma_links):
                                figma_links.append(fl)
                    except (KeyError, AttributeError):
                        pass

            if figma_links:
                for link in figma_links:
                    paragraphs.append({
                        "type": "figma",
                        "lines": [link["url"]],
                        "heading_level": 0,
                        "figma_meta": link,
                    })
                # Remove Figma URLs from text; if nothing remains, skip text paragraph
                remaining = text
                for link in figma_links:
                    remaining = remaining.replace(link["url"], "").strip()
                if not remaining:
                    continue
                text = remaining

            if not text:
                continue

            style_name = (para.style.name or "").lower() if para.style else ""

            # 标题检测
            if style_name.startswith("heading"):
                try:
                    level = int(style_name.replace("heading", "").strip())
                except ValueError:
                    level = 1
                paragraphs.append({
                    "type": "heading",
                    "lines": [text],
                    "heading_level": min(level, 6),
                })
            # 列表检测
            elif child.pPr is not None and child.pPr.numPr is not None:
                if paragraphs and paragraphs[-1]["type"] == "list":
                    paragraphs[-1]["lines"].append(text)
                else:
                    paragraphs.append({
                        "type": "list",
                        "lines": [text],
                        "heading_level": 0,
                    })
            # 普通段落
            else:
                paragraphs.append({
                    "type": "text",
                    "lines": [text],
                    "heading_level": 0,
                })

        elif tag == "tbl":
            table = table_map.get(id(child))
            if not table:
                continue
            rows = []
            for row in table.rows:
                cells = [cell.text.strip() for cell in row.cells]
                rows.append("| " + " | ".join(cells) + " |")
            if rows:
                paragraphs.append({
                    "type": "table",
                    "lines": rows,
                    "heading_level": 0,
                })

    return paragraphs


def parse_document(doc_path: str, images_dir: str | None = None) -> dict:
    """解析文档为结构化数据，支持Markdown和Word格式。"""
    ext = Path(doc_path).suffix.lower()
    if ext in (".docx",):
        raw_paragraphs = _parse_docx(doc_path, images_dir=images_dir)
    elif ext in (".doc",):
        raise ValueError("不支持旧版.doc格式，请转换为.docx后重试")
    else:
        raw_paragraphs = _parse_markdown(doc_path)

    # 构建结构化输出
    result = {
        "source": doc_path,
        "total_paragraphs": len(raw_paragraphs),
        "paragraphs": [],
    }

    for i, para in enumerate(raw_paragraphs):
        content = "\n".join(para["lines"])
        # Image/Figma paragraphs: keep as-is, don't split into sentences
        # Table paragraphs: keep each row as a separate sentence
        if para["type"] in ("image", "figma"):
            sentences = para["lines"]
        elif para["type"] == "table":
            sentences = [line for line in para["lines"] if line.strip()]
        else:
            sentences = _split_sentences(content)

        para_data = {
            "index": i,
            "type": para["type"],
            "heading_level": para["heading_level"],
            "content": content,
            "sentences": sentences,
            "sentence_count": len(sentences),
        }
        if para.get("figma_meta"):
            para_data["figma_meta"] = para["figma_meta"]

        result["paragraphs"].append(para_data)

    return result


def main():
    parser = argparse.ArgumentParser(description="解析策划文档为结构化JSON")
    parser.add_argument("doc_path", help="待解析的文档路径")
    parser.add_argument("--output", "-o", required=True, help="输出JSON文件路径")
    parser.add_argument("--images-dir", help="图片输出目录（仅docx）")
    args = parser.parse_args()

    if not Path(args.doc_path).exists():
        print(f"错误：文件不存在 {args.doc_path}", file=sys.stderr)
        sys.exit(1)

    result = parse_document(args.doc_path, images_dir=args.images_dir)

    output_path = Path(args.output)
    output_path.parent.mkdir(parents=True, exist_ok=True)
    output_path.write_text(json.dumps(result, ensure_ascii=False, indent=2), encoding="utf-8")

    image_count = sum(1 for p in result["paragraphs"] if p["type"] == "image")
    figma_count = sum(1 for p in result["paragraphs"] if p["type"] == "figma")
    msg = f"解析完成：{result['total_paragraphs']} 个段落"
    if image_count:
        msg += f"，{image_count} 张图片"
    if figma_count:
        msg += f"，{figma_count} 个Figma链接"
    print(msg)


if __name__ == "__main__":
    main()
