"""Case-level counts and paired comparisons with resampling by story."""

from collections import defaultdict
from math import sqrt

import numpy as np

VALID = {"silent", "wrong", "relevant"}
OFFERS = {"wrong", "relevant"}


def measures(r: dict) -> dict[str, tuple[int, int]]:
    pos = r["kind"] != "negative"
    valid = r["outcome"] in VALID
    offered = r["outcome"] in OFFERS
    rank = r.get("rank", 0)
    return {
        "primary_at_1": (rank == 1, pos),
        "primary_at_5": (0 < rank <= 5, pos),
        "primary_at_8": (0 < rank <= 8, pos),
        "available": (any(r["grades"]), pos),
        "precision": (r["outcome"] == "relevant", offered),
        "positive_recall": (r["outcome"] == "relevant", valid and pos),
        "false_offer_rate": (offered, valid and not pos),
        "exact_quote": (r.get("exact", False), offered),
        "only_target_text": (
            r.get("quote") == r.get("expected"),
            r["outcome"] == "relevant",
        ),
    }


def rate(count: int, total: int) -> dict:
    """Two-sided Wilson intervals stay nondegenerate for zero observed failures."""
    if not total:
        return {"count": count, "n": 0, "rate": None, "ci95": None}
    p = count / total
    z = 1.96
    center = (p + z * z / (2 * total)) / (1 + z * z / total)
    width = z * sqrt((p * (1 - p) + z * z / (4 * total)) / total) / (1 + z * z / total)
    return {
        "count": count,
        "n": total,
        "rate": round(p, 4),
        "ci95": [round(max(0, center - width), 4), round(min(1, center + width), 4)],
    }


def metrics(rows: list[dict]) -> dict:
    groups = defaultdict(list)
    for row in rows:
        for key, (success, eligible) in measures(row).items():
            values = groups[key]
            if eligible:
                values.append(bool(success))
    result = {k: rate(sum(v), len(v)) for k, v in groups.items()}
    pos = [r for r in rows if r["kind"] != "negative"]
    return {
        "rates": result,
        "cases": len(rows),
        "errors": sum(r["outcome"] == "error" for r in rows),
        "untested": sum(r["outcome"] == "untested" for r in rows),
        "mrr": round(sum(1 / r["rank"] for r in pos if r["rank"]) / len(pos), 4)
        if pos
        else None,
        "ndcg5": round(sum(r["ndcg5"] for r in pos) / len(pos), 4) if pos else None,
        "retrieval_misses": sum(not any(r["grades"]) for r in pos),
        "selection_misses": sum(
            any(r["grades"]) and r["outcome"] in {"silent", "wrong"} for r in pos
        ),
    }


def breakdown(rows: list[dict]) -> dict:
    if rows:
        paired(rows, rows)
    result = metrics(rows)
    result["not_run"] = 200 - len(rows)
    result["quality_checks"] = checks(rows, result)
    result["failure_cases"] = {
        "retrieval": [
            r["case_id"]
            for r in rows
            if r["kind"] != "negative" and not any(r["grades"])
        ],
        "wrong_quote": [
            r["case_id"]
            for r in rows
            if r["kind"] != "negative" and r["outcome"] == "wrong"
        ],
        "unsupported_offer": [
            r["case_id"]
            for r in rows
            if r["kind"] == "negative" and r["outcome"] == "wrong"
        ],
        "missed_with_evidence": [
            r["case_id"] for r in rows if any(r["grades"]) and r["outcome"] == "silent"
        ],
        "invalid_or_unavailable": [
            r["case_id"] for r in rows if r["outcome"] == "error"
        ],
    }
    times = [
        r["selector_ms"] for r in rows if r.get("requests") and r["outcome"] in VALID
    ]
    result["selector_ms"] = {
        "n": len(times),
        "p50": round(float(np.median(times)), 2) if times else None,
        "p95": round(float(np.percentile(times, 95)), 2) if times else None,
    }
    for field in ("scenario", "style", "difficulty", "archive_size", "length"):
        groups = defaultdict(list)
        for r in rows:
            value = r.get(field, "unknown")
            if field == "length":
                n = len(r["current"].split())
                value = "short" if n <= 20 else "medium" if n <= 40 else "long"
            groups[value].append(r)
        result[field] = {k: metrics(v) for k, v in groups.items()}
    return result


def paired(left: list[dict], right: list[dict]) -> list[tuple[dict, dict]]:
    def index(rows: list[dict]) -> dict[str, dict]:
        mapping = {r["case_id"]: r for r in rows}
        if len(mapping) != len(rows) or not rows or len({r["run"] for r in rows}) != 1:
            raise ValueError("Expected one nonempty run with unique cases")
        return mapping

    a, b = index(left), index(right)
    if a.keys() != b.keys() or any(
        any(
            a[k].get(field) != b[k].get(field)
            for field in ("corpus", "current", "kind", "expected", "evidence", "split")
        )
        for k in a
    ):
        raise ValueError("Compare identical cases from the same corpus")
    return [(a[k], b[k]) for k in sorted(a)]


def compare(left: list[dict], right: list[dict]) -> dict:
    pairs = paired(left, right)
    valid = [
        (a, b) for a, b in pairs if a["outcome"] in VALID and b["outcome"] in VALID
    ]
    result = {
        "before": metrics(left),
        "after": metrics(right),
        "valid_pairs": len(valid),
        "regressions": [],
        "wins": [],
        "delta": {},
    }
    for a, b in valid:
        expected = "silent" if a["kind"] == "negative" else "relevant"
        if (a["outcome"] == expected) != (b["outcome"] == expected):
            result["wins" if b["outcome"] == expected else "regressions"].append(
                a["case_id"]
            )
    for name in measures(left[0]):
        totals = defaultdict(lambda: np.zeros((2, 2)))
        for a, b in (
            pairs if name.startswith("primary") or name == "available" else valid
        ):
            for side, row in enumerate((a, b)):
                num, den = measures(row)[name]
                if den:
                    totals[row["topic"]][side] += [int(num), 1]
        if not totals:
            continue
        counts = np.stack(list(totals.values()))
        rng = np.random.default_rng(20)
        samples = counts[rng.integers(len(counts), size=(2000, len(counts)))].sum(
            axis=1
        )
        samples = samples[(samples[:, :, 1] > 0).all(axis=1)]
        if len(samples):
            rates = samples[:, :, 0] / samples[:, :, 1]
            total = counts.sum(axis=0)
            actual = total[:, 0] / total[:, 1]
            result["delta"][name] = {
                "change": round(float(actual[1] - actual[0]), 4),
                "story_bootstrap95": np.quantile(
                    rates[:, 1] - rates[:, 0], [0.025, 0.975]
                )
                .round(4)
                .tolist(),
            }
    return result


def consistency(first: list[dict], second: list[dict], third: list[dict]) -> dict:
    """Agreement requires the same action AND source quote across all three runs."""
    # A large first run can be followed by two shorter repetitions on a fixed prefix.
    if not first or not second or not third:
        raise ValueError("Three nonempty repetitions required")
    first = first[: len(second)]
    rounds = [first, second, third]
    if len({rows[0]["variant"] for rows in rounds}) != 1 or {
        r[0]["repeat"] for r in rounds
    } != {1, 2, 3}:
        raise ValueError("Expected three repeat numbers for the same variant")
    count = 0
    flips = []
    for (a, b), (_, c) in zip(paired(first, second), paired(first, third), strict=True):
        if all(row["outcome"] in VALID for row in (a, b, c)):
            count += 1
            if len({(r["outcome"], r.get("quote")) for r in (a, b, c)}) > 1:
                flips.append(a["case_id"])
    return {
        "agreement": rate(count - len(flips), count),
        "unstable": flips,
        "excluded": len(first) - count,
    }


def checks(rows: list[dict], result: dict) -> dict:
    """Automated screening only. Passing never triggers deployment."""
    failures = []
    pending = ["independent review", "performance and privacy review"]
    if len({r["case_id"] for r in rows}) != 200 or any(
        r["split"] != "heldout" for r in rows
    ):
        pending.append("complete held-out run")
    if result["errors"] or result["untested"]:
        pending.append("unresolved errors or untested cases")
    for name, minimum in (
        ("available", 0.95),
        ("precision", 0.90),
        ("positive_recall", 0.70),
        ("exact_quote", 1),
    ):
        value = result["rates"].get(name, {}).get("rate")
        if value is None:
            pending.append(name)
        elif value < minimum:
            failures.append(name)
    false = result["rates"].get("false_offer_rate", {})
    if not false.get("n"):
        pending.append("false_offer_rate")
    elif false["rate"] >= 0.05:
        failures.append("false_offer_rate")
    elif false["ci95"][1] >= 0.05:
        pending.append("insufficient negative cases to establish <5%")
    return {"below_target": failures, "pending": pending}
