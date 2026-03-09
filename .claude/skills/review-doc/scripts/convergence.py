"""收敛判定脚本：判断多轮评审是否已收敛。"""
import json
import sys
import argparse
from pathlib import Path


def check_convergence(review_dir: str, current_round: int,
                      threshold: float = 0.5, max_rounds: int = 4) -> dict:
    """
    收敛判定。满足任一条件即收敛：
    1. 达到最大轮数
    2. 连续两轮所有通用维度评分变化 < threshold
    3. 新一轮无新增批注且无评分修正
    """
    review_path = Path(review_dir)

    # 条件0：第1轮永远不收敛
    if current_round <= 1:
        return {"converged": False, "reason": "first_round", "round": current_round,
                "details": {}}

    # 条件1：达到最大轮数
    if current_round >= max_rounds:
        return {"converged": True, "reason": "max_rounds", "round": current_round,
                "details": {"max_rounds": max_rounds}}

    # 读取当前轮和上一轮的结果
    current_dir = review_path / f"r{current_round}"
    previous_dir = review_path / f"r{current_round - 1}"

    if not current_dir.exists() or not previous_dir.exists():
        return {"converged": False, "reason": "missing_data", "round": current_round,
                "details": {}}

    # 从 meta.json 读取启用的角色，回退到全部角色
    meta_path = review_path / "meta.json"
    if meta_path.exists():
        meta = json.loads(meta_path.read_text(encoding="utf-8"))
        roles = meta.get("enabled_agents", ["planner", "client_programmer", "server_programmer", "artist", "tester", "operator", "agent_expert"])
    else:
        roles = ["planner", "client_programmer", "server_programmer", "artist", "tester", "operator", "agent_expert"]
    dimensions = [
        "completeness", "feasibility", "clarity", "risk_control",
        "player_experience", "complexity", "maintainability", "project_fit"
    ]

    max_delta = 0.0
    total_new_annotations = 0
    total_new_revisions = 0

    for role in roles:
        curr_file = current_dir / f"{role}.json"
        prev_file = previous_dir / f"{role}.json"

        if not curr_file.exists() or not prev_file.exists():
            continue

        curr = json.loads(curr_file.read_text(encoding="utf-8"))
        prev = json.loads(prev_file.read_text(encoding="utf-8"))

        # 计算评分变化
        for dim in dimensions:
            curr_score = curr.get("common_scores", {}).get(dim, {}).get("score", 0)
            prev_score = prev.get("common_scores", {}).get(dim, {}).get("score", 0)
            delta = abs(curr_score - prev_score)
            max_delta = max(max_delta, delta)

        # 统计新活动
        total_new_annotations += len(curr.get("annotations", []))
        total_new_revisions += len(curr.get("score_revisions", []))

    details = {
        "max_score_delta": max_delta,
        "new_annotations_count": total_new_annotations,
        "new_revisions_count": total_new_revisions,
    }

    # 条件2：评分稳定
    if max_delta < threshold:
        return {"converged": True, "reason": "score_stable",
                "round": current_round, "details": details}

    # 条件3：无新活动
    if total_new_annotations == 0 and total_new_revisions == 0:
        return {"converged": True, "reason": "no_new_activity",
                "round": current_round, "details": details}

    return {"converged": False, "reason": "not_converged",
            "round": current_round, "details": details}


def main():
    parser = argparse.ArgumentParser(description="评审收敛判定")
    parser.add_argument("--review-dir", required=True, help="评审工作目录")
    parser.add_argument("--round", type=int, required=True, help="当前轮次")
    parser.add_argument("--threshold", type=float, default=0.5, help="收敛阈值")
    parser.add_argument("--max-rounds", type=int, default=4, help="最大轮数")
    args = parser.parse_args()

    result = check_convergence(args.review_dir, args.round,
                               args.threshold, args.max_rounds)

    # 同时写入日志文件
    log_path = Path(args.review_dir) / "convergence_log.json"
    log_entries = []
    if log_path.exists():
        log_entries = json.loads(log_path.read_text(encoding="utf-8"))
    log_entries.append(result)
    log_path.write_text(json.dumps(log_entries, ensure_ascii=False, indent=2), encoding="utf-8")

    print(json.dumps(result, ensure_ascii=False))


if __name__ == "__main__":
    main()
