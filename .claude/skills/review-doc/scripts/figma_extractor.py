"""Figma 数据提取脚本：从 Figma API 获取 UI 结构信息，生成评审用的结构化摘要。"""
import json
import os
import sys
import argparse
import time
from pathlib import Path
from urllib.request import Request, urlopen
from urllib.error import HTTPError, URLError


# ---------------------------------------------------------------------------
# Figma API Client
# ---------------------------------------------------------------------------

class FigmaClient:
    """Minimal Figma REST API client using urllib (no external deps)."""

    BASE = "https://api.figma.com/v1"

    def __init__(self, token: str, timeout: int = 30):
        self.token = token
        self.timeout = timeout

    def _get(self, path: str, retries: int = 3) -> dict:
        url = f"{self.BASE}{path}"
        req = Request(url, headers={"X-Figma-Token": self.token})
        delay = 1
        for attempt in range(retries):
            try:
                with urlopen(req, timeout=self.timeout) as resp:
                    return json.loads(resp.read().decode("utf-8"))
            except HTTPError as e:
                if e.code == 429 and attempt < retries - 1:
                    print(f"  Figma API 限流，{delay}s 后重试...", file=sys.stderr)
                    time.sleep(delay)
                    delay *= 2
                    continue
                raise
        return {}

    def get_file_nodes(self, file_key: str, node_ids: list[str] | None = None,
                       depth: int = 3) -> dict:
        path = f"/files/{file_key}"
        params = [f"depth={depth}"]
        if node_ids:
            params.append("ids=" + ",".join(node_ids))
        if params:
            path += "?" + "&".join(params)
        return self._get(path)

    def get_images(self, file_key: str, node_ids: list[str],
                   fmt: str = "png", scale: int = 2) -> dict[str, str]:
        """Export nodes as images, return {node_id: image_url}."""
        ids_str = ",".join(node_ids)
        path = f"/images/{file_key}?ids={ids_str}&format={fmt}&scale={scale}"
        data = self._get(path)
        return data.get("images", {})

    def download_image(self, url: str, dest: Path):
        req = Request(url)
        with urlopen(req, timeout=self.timeout) as resp:
            dest.write_bytes(resp.read())


# ---------------------------------------------------------------------------
# Node Tree Simplification
# ---------------------------------------------------------------------------

def _rgba_hex(color: dict) -> str:
    """Convert Figma RGBA color dict to hex string."""
    r = int(color.get("r", 0) * 255)
    g = int(color.get("g", 0) * 255)
    b = int(color.get("b", 0) * 255)
    return f"#{r:02X}{g:02X}{b:02X}"


def _get_fill_color(node: dict) -> str | None:
    """Extract primary solid fill color from a node."""
    for fill in node.get("fills", []):
        if fill.get("type") == "SOLID" and fill.get("visible", True):
            return _rgba_hex(fill["color"])
    return None


def _simplify_node(node: dict, depth: int, max_depth: int,
                   texts: list, colors: set, fonts: set,
                   components: dict, node_count: list, max_nodes: int) -> dict | None:
    """Recursively simplify a Figma node tree."""
    if node_count[0] >= max_nodes:
        return None
    if not node.get("visible", True):
        return None

    node_count[0] += 1
    ntype = node.get("type", "UNKNOWN")
    name = node.get("name", "")
    bbox = node.get("absoluteBoundingBox", {})
    w = int(bbox.get("width", 0))
    h = int(bbox.get("height", 0))

    # Skip tiny decorative elements
    if w < 4 and h < 4 and ntype not in ("TEXT", "COMPONENT", "INSTANCE"):
        return None

    result: dict = {"name": name, "type": ntype}
    if w > 0 and h > 0:
        result["size"] = f"{w}×{h}"

    # Text content
    if ntype == "TEXT":
        chars = node.get("characters", "")
        if chars:
            texts.append(chars)
            result["text"] = chars[:80] + ("..." if len(chars) > 80 else "")
        style = node.get("style", {})
        if style:
            font_info = []
            if style.get("fontFamily"):
                font_info.append(style["fontFamily"])
            if style.get("fontSize"):
                font_info.append(f"{int(style['fontSize'])}px")
            if style.get("fontWeight") and style["fontWeight"] >= 600:
                font_info.append("Bold")
            if font_info:
                result["font"] = " ".join(font_info)
                fonts.add(result["font"])
        fill_color = _get_fill_color(node)
        if fill_color:
            result["color"] = fill_color
            colors.add(fill_color)

    # Component tracking
    if ntype == "COMPONENT":
        components[name] = components.get(name, 0)
    elif ntype == "INSTANCE":
        comp_name = name
        components[comp_name] = components.get(comp_name, 0) + 1

    # Fill color for non-text nodes
    if ntype not in ("TEXT",):
        fill_color = _get_fill_color(node)
        if fill_color and fill_color not in ("#FFFFFF", "#000000"):
            colors.add(fill_color)

    # Auto Layout info
    layout_mode = node.get("layoutMode")
    if layout_mode and layout_mode != "NONE":
        result["layout"] = "AutoLayout=" + ("H" if layout_mode == "HORIZONTAL" else "V")
        if node.get("itemSpacing"):
            result["layout"] += f", gap={int(node['itemSpacing'])}"
        paddings = []
        for side in ("paddingTop", "paddingRight", "paddingBottom", "paddingLeft"):
            p = node.get(side, 0)
            if p:
                paddings.append(int(p))
        if paddings and any(p > 0 for p in paddings):
            result["layout"] += f", pad={'/'.join(str(p) for p in paddings)}"

    # Corner radius
    cr = node.get("cornerRadius")
    if cr and cr > 0:
        result["radius"] = int(cr)

    # Children
    children = node.get("children", [])
    if children and depth < max_depth:
        child_results = []
        for child in children:
            simplified = _simplify_node(
                child, depth + 1, max_depth,
                texts, colors, fonts, components, node_count, max_nodes
            )
            if simplified:
                child_results.append(simplified)
        if child_results:
            result["children"] = child_results

    return result


def _tree_to_text(node: dict, indent: int = 0) -> str:
    """Convert simplified node tree to indented text representation."""
    prefix = "│   " * indent
    connector = "├── " if indent > 0 else ""

    parts = [node.get("type", ""), f'"{node.get("name", "")}"']
    if node.get("size"):
        parts.append(f"({node['size']})")
    if node.get("layout"):
        parts.append(f"({node['layout']})")
    if node.get("font"):
        parts.append(f"[{node['font']}]")
    if node.get("color"):
        parts.append(node["color"])
    if node.get("text"):
        parts.append(f"「{node['text']}」")
    if node.get("radius"):
        parts.append(f"r={node['radius']}")

    line = prefix + connector + " ".join(parts)
    lines = [line]

    for child in node.get("children", []):
        lines.append(_tree_to_text(child, indent + 1))

    return "\n".join(lines)


# ---------------------------------------------------------------------------
# Main Extraction
# ---------------------------------------------------------------------------

def extract_figma_data(parsed_doc: dict, output_dir: str, token: str,
                       depth: int = 3, max_nodes: int = 500,
                       export_scale: int = 2, export_format: str = "png",
                       export_images: bool = True, timeout: int = 30) -> dict:
    """Extract Figma data for all figma paragraphs in parsed_doc."""
    out_path = Path(output_dir)
    out_path.mkdir(parents=True, exist_ok=True)

    client = FigmaClient(token, timeout=timeout)

    figma_items = []
    errors = []

    # Collect all figma paragraphs
    figma_paras = [
        p for p in parsed_doc.get("paragraphs", [])
        if p.get("type") == "figma" and p.get("figma_meta")
    ]

    if not figma_paras:
        print("未发现 Figma 链接")
        return {"figma_items": [], "errors": []}

    print(f"发现 {len(figma_paras)} 个 Figma 链接，开始提取...")

    for para in figma_paras:
        meta = para["figma_meta"]
        file_key = meta["file_key"]
        node_id = meta.get("node_id", "")
        url = meta["url"]
        item_id = f"{file_key}_{node_id}" if node_id else file_key

        print(f"  提取: {url}")

        try:
            # Fetch node data
            node_ids = [node_id] if node_id else None
            api_data = client.get_file_nodes(file_key, node_ids=node_ids, depth=depth)

            file_name = api_data.get("name", meta.get("file_name", ""))

            # Find the target node
            if node_id and "nodes" in api_data:
                # When using ids parameter, response has nodes dict
                node_data = api_data["nodes"].get(node_id, {}).get("document", {})
            elif node_id:
                # Fallback: search in document tree
                node_data = _find_node(api_data.get("document", {}), node_id)
                if not node_data:
                    node_data = api_data.get("document", {})
            else:
                # No node_id: use the first page
                doc_node = api_data.get("document", {})
                pages = doc_node.get("children", [])
                node_data = pages[0] if pages else doc_node

            node_name = node_data.get("name", "")

            # Simplify node tree
            texts: list[str] = []
            colors: set[str] = set()
            fonts: set[str] = set()
            components: dict[str, int] = {}
            node_count = [0]

            tree = _simplify_node(
                node_data, 0, depth,
                texts, colors, fonts, components, node_count, max_nodes
            )

            structure_tree = _tree_to_text(tree) if tree else "(空节点)"
            truncated = node_count[0] >= max_nodes

            # Style summary
            style_parts = []
            if colors:
                color_list = sorted(colors)[:10]
                style_parts.append("颜色: " + " ".join(f"●{c}" for c in color_list))
            if fonts:
                font_list = sorted(fonts)[:8]
                style_parts.append("字体: " + ", ".join(font_list))
            style_summary = "\n".join(style_parts) if style_parts else "(无样式信息)"

            # Component stats
            comp_parts = []
            for cname, count in sorted(components.items(), key=lambda x: -x[1])[:15]:
                comp_parts.append(f"{cname}(×{count})" if count > 0 else cname)
            component_stats = "组件: " + ", ".join(comp_parts) if comp_parts else "(无组件)"

            # Export thumbnail
            thumbnail = ""
            if export_images:
                try:
                    export_node_id = node_id if node_id else node_data.get("id", "0:1")
                    image_urls = client.get_images(
                        file_key, [export_node_id],
                        fmt=export_format, scale=export_scale
                    )
                    img_url = image_urls.get(export_node_id)
                    if img_url:
                        thumb_filename = f"figma_{item_id}.{export_format}"
                        thumb_path = out_path / thumb_filename
                        client.download_image(img_url, thumb_path)
                        thumbnail = thumb_filename
                        print(f"    缩略图: {thumb_filename}")
                except Exception as e:
                    print(f"    缩略图导出失败: {e}", file=sys.stderr)

            # Save raw structure for reference
            raw_path = out_path / f"{item_id}_structure.json"
            raw_path.write_text(json.dumps(tree or {}, ensure_ascii=False, indent=2), encoding="utf-8")

            item = {
                "paragraph_index": para["index"],
                "url": url,
                "file_key": file_key,
                "node_id": node_id,
                "file_name": file_name,
                "node_name": node_name,
                "thumbnail": thumbnail,
                "structure_tree": structure_tree,
                "style_summary": style_summary,
                "component_stats": component_stats,
                "text_contents": texts[:50],
                "node_count": node_count[0],
                "truncated": truncated,
            }
            figma_items.append(item)
            print(f"    节点数: {node_count[0]}{'（已截断）' if truncated else ''}")

            # Rate limit courtesy: 1s between requests
            time.sleep(1)

        except HTTPError as e:
            err_msg = f"Figma API 错误 {e.code}: {url}"
            if e.code == 403:
                err_msg += " (无访问权限，请检查 Token 是否有该文件的读取权限)"
            elif e.code == 404:
                err_msg += " (文件或节点不存在)"
            print(f"    错误: {err_msg}", file=sys.stderr)
            errors.append({"url": url, "error": err_msg})
        except (URLError, OSError) as e:
            err_msg = f"网络错误: {url} - {e}"
            print(f"    错误: {err_msg}", file=sys.stderr)
            errors.append({"url": url, "error": err_msg})
        except Exception as e:
            err_msg = f"提取失败: {url} - {e}"
            print(f"    错误: {err_msg}", file=sys.stderr)
            errors.append({"url": url, "error": err_msg})

    result = {
        "figma_items": figma_items,
        "errors": errors,
    }
    return result


def _find_node(root: dict, node_id: str) -> dict | None:
    """Recursively find a node by ID in the tree."""
    if root.get("id") == node_id:
        return root
    for child in root.get("children", []):
        found = _find_node(child, node_id)
        if found:
            return found
    return None


# ---------------------------------------------------------------------------
# CLI
# ---------------------------------------------------------------------------

def main():
    parser = argparse.ArgumentParser(description="从 Figma API 提取 UI 结构数据")
    parser.add_argument("--parsed-doc", required=True, help="parsed_doc.json 路径")
    parser.add_argument("--output-dir", required=True, help="输出目录")
    parser.add_argument("--token", help="Figma API Token (或设置 FIGMA_TOKEN 环境变量)")
    parser.add_argument("--depth", type=int, default=3, help="节点树最大深度 (默认 3)")
    parser.add_argument("--max-nodes", type=int, default=500, help="最大节点数 (默认 500)")
    parser.add_argument("--export-images", action="store_true", default=True, help="导出缩略图")
    parser.add_argument("--no-images", action="store_true", help="不导出缩略图")
    parser.add_argument("--scale", type=int, default=2, help="导出图片缩放 (默认 2)")
    parser.add_argument("--format", default="png", choices=["png", "svg", "pdf"], help="导出格式")
    parser.add_argument("--timeout", type=int, default=30, help="API 超时秒数")
    args = parser.parse_args()

    # Resolve token
    token = args.token or os.environ.get("FIGMA_TOKEN", "")
    if not token:
        print("错误: 未提供 Figma API Token。请通过 --token 参数或 FIGMA_TOKEN 环境变量设置。",
              file=sys.stderr)
        sys.exit(1)

    # Read parsed doc
    doc_path = Path(args.parsed_doc)
    if not doc_path.exists():
        print(f"错误: 文件不存在 {doc_path}", file=sys.stderr)
        sys.exit(1)
    parsed_doc = json.loads(doc_path.read_text(encoding="utf-8"))

    # Extract
    result = extract_figma_data(
        parsed_doc,
        output_dir=args.output_dir,
        token=token,
        depth=args.depth,
        max_nodes=args.max_nodes,
        export_scale=args.scale,
        export_format=args.format,
        export_images=not args.no_images,
        timeout=args.timeout,
    )

    # Write output
    out_file = Path(args.output_dir) / "figma_data.json"
    out_file.write_text(json.dumps(result, ensure_ascii=False, indent=2), encoding="utf-8")

    n_ok = len(result["figma_items"])
    n_err = len(result["errors"])
    print(f"Figma 提取完成: {n_ok} 个成功" + (f", {n_err} 个失败" if n_err else ""))


if __name__ == "__main__":
    main()
