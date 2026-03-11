"""报告生成脚本：将评审结果生成Markdown报告。"""
import json
import argparse
from pathlib import Path
from datetime import datetime


DIM_NAMES = {
    "completeness": "完整性",
    "feasibility": "可行性",
    "clarity": "清晰度",
    "risk_control": "风险控制",
    "player_experience": "玩家体验",
    "complexity": "复杂度",
    "maintainability": "可维护/迭代性",
    "project_fit": "项目适配度",
}

ROLE_NAMES = {
    "planner": "策划",
    "client_programmer": "客户端程序",
    "server_programmer": "服务器程序",
    "artist": "美术",
    "tester": "测试",
    "operator": "运营",
    "agent_expert": "Agent专家",
    "product_manager": "产品经理",
    "developer": "程序开发",
    "qa": "质量保证",
    "marketing": "市场运营",
}


def generate_report(review_dir: str, output_path: str) -> None:
    review_path = Path(review_dir)

    # 读取计算得分
    scores_file = review_path / "calculated_scores.json"
    if not scores_file.exists():
        raise FileNotFoundError("calculated_scores.json 不存在，请先运行 score_calculator.py")
    scores = json.loads(scores_file.read_text(encoding="utf-8"))

    # 读取制作人裁决
    verdict_file = review_path / "producer_verdict.json"
    verdict = None
    if verdict_file.exists():
        verdict = json.loads(verdict_file.read_text(encoding="utf-8"))

    # 读取解析后的文档信息
    parsed_file = review_path / "parsed_doc.json"
    doc_info = ""
    if parsed_file.exists():
        parsed = json.loads(parsed_file.read_text(encoding="utf-8"))
        doc_info = parsed.get("source", "未知文档")

    # 从 meta.json 读取团队和启用的角色
    meta_path = review_path / "meta.json"
    default_game_roles = ["planner", "client_programmer", "server_programmer", "artist", "tester", "operator", "agent_expert"]
    default_internet_roles = ["product_manager", "developer", "qa", "marketing", "agent_expert"]
    if meta_path.exists():
        meta = json.loads(meta_path.read_text(encoding="utf-8"))
        team_id = meta.get("team", "game")
        default_roles = default_internet_roles if team_id == "internet" else default_game_roles
        enabled_roles = meta.get("enabled_agents", default_roles)
    else:
        enabled_roles = default_game_roles

    # 确定轮数
    round_dirs = sorted(
        [d for d in review_path.iterdir() if d.is_dir() and d.name.startswith("r")],
        key=lambda d: int(d.name[1:])
    )
    total_rounds = len(round_dirs)

    # 收集所有轮次的批注
    all_annotations = []
    for rd in round_dirs:
        for json_file in sorted(rd.glob("*.json")):
            try:
                data = json.loads(json_file.read_text(encoding="utf-8"))
            except json.JSONDecodeError:
                continue
            role = data.get("role", json_file.stem)
            rnd = data.get("round", 0)
            for ann in data.get("annotations", []):
                # Normalize variant annotation formats
                if "target" in ann and isinstance(ann["target"], dict):
                    ann.setdefault("paragraph_index", ann["target"].get("index", 0))
                    ann.setdefault("sentence_index", ann["target"].get("sentence_index", 0))
                if "target_index" in ann:
                    ann.setdefault("paragraph_index", ann["target_index"])
                if "target_sentence" in ann:
                    ann.setdefault("sentence_index", ann["target_sentence"])
                if "quote" in ann:
                    ann.setdefault("original_text", ann["quote"])
                if "comment" in ann:
                    ann.setdefault("content", ann["comment"])
                if "category" in ann:
                    ann.setdefault("dimension", ann["category"])
                if "severity" in ann and "type" not in ann:
                    ann["type"] = {"critical": "concern", "major": "concern", "minor": "suggestion"}.get(ann["severity"], "concern")
                if ann.get("type") in ("problem", "issue"):
                    ann["type"] = "concern"
                ann.setdefault("paragraph_index", 0)
                ann.setdefault("sentence_index", 0)
                ann.setdefault("original_text", "")
                ann.setdefault("content", "")
                ann["_role"] = role
                ann["_round"] = rnd
                all_annotations.append(ann)

    # 生成报告
    lines = []
    lines.append("# 策划文档评审报告\n")

    # 基本信息
    lines.append("## 基本信息\n")
    lines.append(f"- **文档路径**: {doc_info}")
    lines.append(f"- **文档类型**: {scores['doc_type']}")
    lines.append(f"- **评审时间**: {datetime.now().strftime('%Y-%m-%d %H:%M')}")
    lines.append(f"- **评审轮数**: {total_rounds}")
    lines.append("")

    # 总评
    lines.append("## 总评\n")
    lines.append(f"- **总分**: {scores['total_score']}/100")
    lines.append(f"- **评级**: {scores['rating']}")
    if verdict and verdict.get("final_comments"):
        lines.append(f"- **制作人总评**: {verdict['final_comments']}")
    lines.append("")

    # 否决线检查
    lines.append("## 否决线检查\n")
    if scores["veto_triggered"]:
        lines.append("**未通过**\n")
        for reason in scores["veto_reasons"]:
            lines.append(f"- {reason}")
    else:
        lines.append("**通过** (无触发项)")
    lines.append("")

    # 通用维度明细
    lines.append("## 通用维度明细\n")
    role_headers = " | ".join(ROLE_NAMES.get(r, r) for r in enabled_roles)
    header = f"| 维度 | {role_headers} | 加权分 | 权重 | 贡献 |"
    separator = "|------" + "|------" * len(enabled_roles) + "|--------|------|------|"
    lines.append(header)
    lines.append(separator)

    for dim_key, dim_info in scores["common_dimensions"].items():
        dim_name = DIM_NAMES.get(dim_key, dim_key)
        role_scores = dim_info["role_scores"]
        row = f"| {dim_name} "
        for role in enabled_roles:
            row += f"| {role_scores.get(role, '-')} "
        row += f"| {dim_info['weighted_score']} | {dim_info['weight_pct']}% | {dim_info['contribution']} |"
        lines.append(row)
    lines.append("")

    # 角色专属维度
    lines.append("## 角色专属维度\n")
    for role_key in enabled_roles:
        role_info = scores["role_specific"].get(role_key)
        if not role_info:
            continue
        role_name = ROLE_NAMES.get(role_key, role_key)
        lines.append(f"### {role_name}\n")
        lines.append("| 维度 | 分数 |")
        lines.append("|------|------|")
        for dim_name, dim_score in role_info["dimensions"].items():
            lines.append(f"| {dim_name} | {dim_score} |")
        lines.append(f"\n平均分: {role_info['avg_score']} | 权重: {role_info['weight_pct']}% | 贡献: {role_info['contribution']}\n")

    # 改进建议
    if verdict and verdict.get("improvement_priorities"):
        priorities = verdict["improvement_priorities"]
        lines.append("## 改进建议\n")

        if priorities.get("must_fix"):
            lines.append("### 必须修改\n")
            for item in priorities["must_fix"]:
                lines.append(f"- {item}")
            lines.append("")

        if priorities.get("should_fix"):
            lines.append("### 强烈建议\n")
            for item in priorities["should_fix"]:
                lines.append(f"- {item}")
            lines.append("")

        if priorities.get("optional"):
            lines.append("### 可选优化\n")
            for item in priorities["optional"]:
                lines.append(f"- {item}")
            lines.append("")

    # 争议裁决
    if verdict and verdict.get("verdicts"):
        lines.append("## 争议裁决\n")
        lines.append("| 争议点 | 涉及角色 | 裁决 | 理由 |")
        lines.append("|--------|---------|------|------|")
        for v in verdict["verdicts"]:
            agents = ", ".join(v.get("agents_involved", []))
            lines.append(f"| {v['dispute']} | {agents} | {v['verdict']} | {v['reason']} |")
        lines.append("")

    # 批注汇总
    if all_annotations:
        lines.append("## 批注汇总\n")
        # 按段落排序
        all_annotations.sort(key=lambda a: (a.get("paragraph_index", 0), a.get("sentence_index", 0)))
        for ann in all_annotations:
            role_name = ROLE_NAMES.get(ann.get("_role", ""), ann.get("_role", ""))
            ann_type = ann.get("type", "")
            type_icon = {"concern": "[问题]", "suggestion": "[建议]", "approval": "[肯定]", "question": "[疑问]"}.get(ann_type, f"[{ann_type}]")
            lines.append(f"- **{type_icon} {role_name} R{ann.get('_round', '?')}** | P{ann.get('paragraph_index', '?')}.S{ann.get('sentence_index', '?')}")
            if ann.get("original_text"):
                lines.append(f"  > {ann['original_text']}")
            lines.append(f"  {ann.get('content', '')}")
            if ann.get("suggestion"):
                lines.append(f"  **修改建议**: {ann['suggestion']}")
            lines.append("")

    report = "\n".join(lines)
    Path(output_path).parent.mkdir(parents=True, exist_ok=True)
    Path(output_path).write_text(report, encoding="utf-8")
    print(f"报告已生成: {output_path}")


def main():
    parser = argparse.ArgumentParser(description="生成评审报告")
    parser.add_argument("--review-dir", required=True, help="评审工作目录")
    parser.add_argument("--output", "-o", required=True, help="输出报告路径")
    args = parser.parse_args()

    generate_report(args.review_dir, args.output)


if __name__ == "__main__":
    main()
