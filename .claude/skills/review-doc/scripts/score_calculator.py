"""评分计算脚本：按权重矩阵计算最终分数。"""
import json
import sys
import argparse
from pathlib import Path


# ─── 游戏团队权重 ────────────────────────────────────────

GAME_ROLE_WEIGHTS = {
    "completeness":      {"planner": 0.30, "client_programmer": 0.10, "server_programmer": 0.10, "artist": 0.10, "tester": 0.25, "operator": 0.15, "agent_expert": 0.15},
    "feasibility":       {"planner": 0.15, "client_programmer": 0.15, "server_programmer": 0.25, "artist": 0.15, "tester": 0.15, "operator": 0.15, "agent_expert": 0.35},
    "clarity":           {"planner": 0.20, "client_programmer": 0.10, "server_programmer": 0.10, "artist": 0.20, "tester": 0.20, "operator": 0.20, "agent_expert": 0.20},
    "risk_control":      {"planner": 0.20, "client_programmer": 0.10, "server_programmer": 0.20, "artist": 0.10, "tester": 0.25, "operator": 0.15, "agent_expert": 0.30},
    "player_experience": {"planner": 0.35, "client_programmer": 0.08, "server_programmer": 0.02, "artist": 0.20, "tester": 0.15, "operator": 0.20, "agent_expert": 0.10},
    "complexity":        {"planner": 0.25, "client_programmer": 0.15, "server_programmer": 0.20, "artist": 0.10, "tester": 0.15, "operator": 0.15, "agent_expert": 0.30},
    "maintainability":   {"planner": 0.20, "client_programmer": 0.15, "server_programmer": 0.20, "artist": 0.10, "tester": 0.20, "operator": 0.15, "agent_expert": 0.25},
    "project_fit":       {"planner": 0.25, "client_programmer": 0.15, "server_programmer": 0.10, "artist": 0.15, "tester": 0.15, "operator": 0.20, "agent_expert": 0.20},
}

GAME_DOC_TYPE_WEIGHTS = {
    "系统策划": {"completeness": 15, "feasibility": 12, "clarity": 10, "risk_control": 8,
                "player_experience": 8, "complexity": 8, "maintainability": 7, "project_fit": 7},
    "数值策划": {"completeness": 12, "feasibility": 10, "clarity": 12, "risk_control": 8,
                "player_experience": 5, "complexity": 10, "maintainability": 8, "project_fit": 10},
    "关卡策划": {"completeness": 12, "feasibility": 10, "clarity": 10, "risk_control": 8,
                "player_experience": 15, "complexity": 5, "maintainability": 5, "project_fit": 10},
    "运营策划": {"completeness": 12, "feasibility": 10, "clarity": 10, "risk_control": 8,
                "player_experience": 8, "complexity": 5, "maintainability": 7, "project_fit": 10},
}

GAME_ROLE_SPECIFIC_WEIGHTS = {
    "系统策划": {"planner": 7, "client_programmer": 4, "server_programmer": 4, "artist": 4, "tester": 4, "operator": 3, "agent_expert": 5},
    "数值策划": {"planner": 8, "client_programmer": 3, "server_programmer": 3, "artist": 3, "tester": 4, "operator": 5, "agent_expert": 4},
    "关卡策划": {"planner": 8, "client_programmer": 3, "server_programmer": 3, "artist": 6, "tester": 3, "operator": 3, "agent_expert": 4},
    "运营策划": {"planner": 5, "client_programmer": 3, "server_programmer": 3, "artist": 3, "tester": 5, "operator": 12, "agent_expert": 4},
}

# ─── 互联网产品团队权重 ──────────────────────────────────

INTERNET_ROLE_WEIGHTS = {
    "completeness":      {"product_manager": 0.30, "developer": 0.15, "qa": 0.25, "marketing": 0.15, "agent_expert": 0.15},
    "feasibility":       {"product_manager": 0.15, "developer": 0.30, "qa": 0.15, "marketing": 0.10, "agent_expert": 0.30},
    "clarity":           {"product_manager": 0.25, "developer": 0.20, "qa": 0.25, "marketing": 0.15, "agent_expert": 0.15},
    "risk_control":      {"product_manager": 0.20, "developer": 0.25, "qa": 0.25, "marketing": 0.10, "agent_expert": 0.20},
    "player_experience": {"product_manager": 0.35, "developer": 0.15, "qa": 0.15, "marketing": 0.25, "agent_expert": 0.10},
    "complexity":        {"product_manager": 0.20, "developer": 0.30, "qa": 0.15, "marketing": 0.10, "agent_expert": 0.25},
    "maintainability":   {"product_manager": 0.15, "developer": 0.30, "qa": 0.20, "marketing": 0.10, "agent_expert": 0.25},
    "project_fit":       {"product_manager": 0.30, "developer": 0.15, "qa": 0.10, "marketing": 0.25, "agent_expert": 0.20},
}

INTERNET_DOC_TYPE_WEIGHTS = {
    "产品PRD":   {"completeness": 15, "feasibility": 10, "clarity": 12, "risk_control": 8,
                  "player_experience": 10, "complexity": 8, "maintainability": 7, "project_fit": 5},
    "技术方案":  {"completeness": 12, "feasibility": 15, "clarity": 10, "risk_control": 10,
                  "player_experience": 5, "complexity": 10, "maintainability": 10, "project_fit": 3},
    "运营方案":  {"completeness": 12, "feasibility": 10, "clarity": 10, "risk_control": 8,
                  "player_experience": 8, "complexity": 5, "maintainability": 7, "project_fit": 15},
    "商业计划":  {"completeness": 15, "feasibility": 12, "clarity": 10, "risk_control": 10,
                  "player_experience": 5, "complexity": 5, "maintainability": 5, "project_fit": 13},
}

INTERNET_ROLE_SPECIFIC_WEIGHTS = {
    "产品PRD":   {"product_manager": 10, "developer": 5, "qa": 5, "marketing": 7, "agent_expert": 5},
    "技术方案":  {"product_manager": 5, "developer": 12, "qa": 7, "marketing": 3, "agent_expert": 8},
    "运营方案":  {"product_manager": 7, "developer": 3, "qa": 5, "marketing": 12, "agent_expert": 5},
    "商业计划":  {"product_manager": 10, "developer": 3, "qa": 3, "marketing": 10, "agent_expert": 5},
}

# ─── 团队权重索引 ────────────────────────────────────────

TEAM_WEIGHTS = {
    "game": {
        "role_weights": GAME_ROLE_WEIGHTS,
        "doc_type_weights": GAME_DOC_TYPE_WEIGHTS,
        "role_specific_weights": GAME_ROLE_SPECIFIC_WEIGHTS,
        "default_roles": ["planner", "client_programmer", "server_programmer", "artist", "tester", "operator", "agent_expert"],
    },
    "internet": {
        "role_weights": INTERNET_ROLE_WEIGHTS,
        "doc_type_weights": INTERNET_DOC_TYPE_WEIGHTS,
        "role_specific_weights": INTERNET_ROLE_SPECIFIC_WEIGHTS,
        "default_roles": ["product_manager", "developer", "qa", "marketing", "agent_expert"],
    },
}

# 向后兼容别名
ROLE_WEIGHTS = GAME_ROLE_WEIGHTS
DOC_TYPE_WEIGHTS = GAME_DOC_TYPE_WEIGHTS
ROLE_SPECIFIC_WEIGHTS = GAME_ROLE_SPECIFIC_WEIGHTS


def calculate_final_scores(review_dir: str, doc_type: str) -> dict:
    """按打分理论计算最终分数。"""
    review_path = Path(review_dir)

    # 找到最大轮次
    round_dirs = sorted(
        [d for d in review_path.iterdir() if d.is_dir() and d.name.startswith("r")],
        key=lambda d: int(d.name[1:])
    )
    if not round_dirs:
        print("错误：未找到任何评审轮次目录", file=sys.stderr)
        sys.exit(1)

    last_round_dir = round_dirs[-1]

    # 从 meta.json 读取团队和启用的角色
    meta_path = review_path / "meta.json"
    if meta_path.exists():
        meta = json.loads(meta_path.read_text(encoding="utf-8"))
        team_id = meta.get("team", "game")
        team_cfg = TEAM_WEIGHTS.get(team_id, TEAM_WEIGHTS["game"])
        roles = meta.get("enabled_agents", team_cfg["default_roles"])
    else:
        team_id = "game"
        team_cfg = TEAM_WEIGHTS["game"]
        roles = team_cfg["default_roles"]

    role_data = {}
    for role in roles:
        f = last_round_dir / f"{role}.json"
        if f.exists():
            role_data[role] = json.loads(f.read_text(encoding="utf-8"))

    if not role_data:
        print("错误：未找到任何角色评审数据", file=sys.stderr)
        sys.exit(1)

    # 计算通用维度加权得分
    team_doc_weights = team_cfg["doc_type_weights"]
    team_role_weights = team_cfg["role_weights"]
    fallback_doc = list(team_doc_weights.keys())[0]
    dim_weights = team_doc_weights.get(doc_type, team_doc_weights[fallback_doc])
    common_result = {}
    total_common = 0.0

    for dim, weight_pct in dim_weights.items():
        weighted_score = 0.0
        role_detail = {}
        total_weight = 0.0

        for role in roles:
            if role not in role_data:
                continue
            score = role_data[role].get("common_scores", {}).get(dim, {}).get("score", 5)
            role_weight = team_role_weights.get(dim, {}).get(role, 0.15)
            weighted_score += score * role_weight
            total_weight += role_weight
            role_detail[role] = score

        # 归一化（如有缺失角色）
        if total_weight > 0 and total_weight < 1.0:
            weighted_score = weighted_score / total_weight

        contribution = (weighted_score / 10) * weight_pct
        total_common += contribution

        common_result[dim] = {
            "role_scores": role_detail,
            "weighted_score": round(weighted_score, 2),
            "weight_pct": weight_pct,
            "contribution": round(contribution, 2),
        }

    # 计算角色专属维度得分
    team_rsp_weights = team_cfg["role_specific_weights"]
    fallback_rsp = list(team_rsp_weights.keys())[0]
    role_specific_weights = team_rsp_weights.get(doc_type, team_rsp_weights[fallback_rsp])
    role_specific_result = {}
    total_role_specific = 0.0

    for role in roles:
        role_scores = role_data.get(role, {}).get("role_scores", {})
        weight_pct = role_specific_weights.get(role, 5)

        if role_scores:
            scores = [v.get("score", 5) if isinstance(v, dict) else v
                      for v in role_scores.values()]
            avg_score = sum(scores) / len(scores) if scores else 5.0
        else:
            avg_score = 5.0

        contribution = (avg_score / 10) * weight_pct
        total_role_specific += contribution

        role_specific_result[role] = {
            "dimensions": {k: v.get("score", 5) if isinstance(v, dict) else v
                          for k, v in role_scores.items()},
            "avg_score": round(avg_score, 2),
            "weight_pct": weight_pct,
            "contribution": round(contribution, 2),
        }

    # 总分
    total_score = round(total_common + total_role_specific, 1)

    # 否决线检查
    veto_triggered = False
    veto_reasons = []

    for dim, info in common_result.items():
        if info["weighted_score"] <= 3.0:
            veto_triggered = True
            veto_reasons.append(f"通用维度[{dim}]加权得分 {info['weighted_score']} <= 3.0")
        if dim == "completeness" and info["weighted_score"] <= 4.0:
            veto_triggered = True
            veto_reasons.append(f"完整性 {info['weighted_score']} <= 4.0（底线维度）")

    for role, info in role_specific_result.items():
        for dim_name, score in info["dimensions"].items():
            if score <= 2.0:
                veto_triggered = True
                veto_reasons.append(f"角色专属维度[{role}.{dim_name}] = {score} <= 2.0")

    # 评级
    if veto_triggered:
        rating = "D"
    elif total_score >= 90:
        rating = "S"
    elif total_score >= 80:
        rating = "A"
    elif total_score >= 70:
        rating = "B"
    elif total_score >= 60:
        rating = "C"
    else:
        rating = "D"

    return {
        "total_score": total_score,
        "rating": rating,
        "veto_triggered": veto_triggered,
        "veto_reasons": veto_reasons,
        "common_dimensions": common_result,
        "role_specific": role_specific_result,
        "doc_type": doc_type,
        "last_round": last_round_dir.name,
    }


def main():
    parser = argparse.ArgumentParser(description="评分加权计算")
    parser.add_argument("--review-dir", required=True, help="评审工作目录")
    parser.add_argument("--doc-type", default="系统策划", help="文档类型")
    args = parser.parse_args()

    result = calculate_final_scores(args.review_dir, args.doc_type)

    output_path = Path(args.review_dir) / "calculated_scores.json"
    output_path.write_text(json.dumps(result, ensure_ascii=False, indent=2), encoding="utf-8")

    print(f"总分: {result['total_score']}/100  评级: {result['rating']}")
    if result["veto_triggered"]:
        print(f"否决线触发: {'; '.join(result['veto_reasons'])}")


if __name__ == "__main__":
    main()
