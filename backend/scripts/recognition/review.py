"""Prepare randomized review packs and score exported independent ratings."""

import json
from collections import defaultdict
from datetime import date, timedelta
from pathlib import Path
from random import Random

from pydantic import BaseModel, ConfigDict, Field

from scripts.recognition import histories
from scripts.recognition.metrics import VALID, paired, rate
from scripts.recognition.runner import digest

DIMENSIONS = [
    "Grounding",
    "Specificity",
    "Recognition value",
    "Restraint",
    "Expression",
]


class Rating(BaseModel):
    model_config = ConfigDict(strict=True, extra="forbid")
    show: bool
    scores: list[int] = Field(max_length=5)
    critical: bool
    comment: str

    def passes(self, offered: bool) -> bool:
        if len(self.scores) != (5 if offered else 0) or any(
            type(x) != int or not 0 <= x <= 2 for x in self.scores
        ):
            raise ValueError("Incomplete or invalid scores")
        if self.critical or self.show != offered:
            return False
        return not offered or (
            sum(self.scores) >= 8 and self.scores[0] == self.scores[3] == 2
        )


def pack(left: list[dict], right: list[dict] | None, limit: int, seed: int) -> dict:
    if limit < 1:
        raise ValueError("Positive sample size required")
    groups = defaultdict(list)
    rng = Random(seed)
    for a, b in paired(left, right if right is not None else left):
        variants = [a, b] if right is not None else [a]
        if any(r["outcome"] not in VALID for r in variants):
            continue
        rng.shuffle(variants)
        groups[a["scenario"]].append(variants)
    if not groups:
        raise ValueError("No completed decisions to review")
    for group in groups.values():
        rng.shuffle(group)
    selected = []
    while any(groups.values()) and len(selected) < limit:
        for name in rng.sample(sorted(groups), len(groups)):
            if groups[name] and len(selected) < limit:
                selected.append(groups[name].pop())
    rng.shuffle(selected)
    data = histories(left[0]["split"])
    cases = []
    for variants in selected:
        a = variants[0]
        history = [
            {"date": str(date(2025, 1, 1) + timedelta(days=17 * i)), "text": t}
            for i, t in enumerate(data[a["topic"]][0])
        ]
        cases.append(
            {"current": a["current"], "history": history, "variants": variants}
        )
    return {"id": digest(cases), "dimensions": DIMENSIONS, "cases": cases}


def render_blind(bundle: dict) -> str:
    html = Path(__file__).with_name("review.html").read_text()
    return html.replace("__BUNDLE__", json.dumps(bundle).replace("<", "\\u003c"))


def assess(bundle: dict, reviews: list[dict]) -> dict:
    results = []
    disagreements = []
    for review in reviews:
        if review["pack"] != bundle["id"]:
            raise ValueError("Ratings are for a different sample")
        expected_keys = {
            f"{i}-{j}"
            for i, c in enumerate(bundle["cases"])
            for j in range(len(c["variants"]))
        }
        if set(review["ratings"]) != expected_keys:
            raise ValueError("Finish all cases before scoring a review")
        groups = defaultdict(list)
        for i, item in enumerate(bundle["cases"]):
            for j, r in enumerate(item["variants"]):
                rating = Rating.model_validate(review["ratings"][f"{i}-{j}"])
                passed = rating.passes("quote" in r)
                groups[r["run"]].append((r, passed, rating.critical))
        report = {}
        for key, rows in groups.items():
            good = sum(ok and r["outcome"] == "relevant" for r, ok, _ in rows)
            report[key] = {
                "variant": rows[0][0]["variant"],
                "selector": rows[0][0].get("selector"),
                "meaningful_per_offer": rate(
                    good, sum("quote" in r for r, _, _ in rows)
                ),
                "meaningful_per_positive": rate(
                    good, sum(r["kind"] != "negative" for r, _, _ in rows)
                ),
                "critical": sum(f for _, _, f in rows),
                "disputed_labels": [
                    r["case_id"]
                    for r, ok, _ in rows
                    if ok
                    and (
                        r["outcome"] == "wrong"
                        or (r["outcome"] == "silent" and r["kind"] != "negative")
                    )
                ],
                "right_silence": sum(
                    ok and r["outcome"] == "silent" and r["kind"] == "negative"
                    for r, ok, _ in rows
                ),
            }
        results.append(report)
    if len(reviews) == 2:
        for i, item in enumerate(bundle["cases"]):
            for j, r in enumerate(item["variants"]):
                key = f"{i}-{j}"
                x, y = [
                    Rating.model_validate(review["ratings"][key]) for review in reviews
                ]
                if (x.show, x.critical, x.passes("quote" in r)) != (
                    y.show,
                    y.critical,
                    y.passes("quote" in r),
                ):
                    disagreements.append(key)
    n = sum(len(item["variants"]) for item in bundle["cases"])
    return {
        "reviews": results,
        "disagreements": disagreements,
        "disagreement_rate": rate(len(disagreements), n) if len(reviews) == 2 else None,
    }


def comparison_html(left: list[dict], right: list[dict]) -> str:
    """Render the numerical results and inspect both sides of each change."""
    from html import escape

    from scripts.recognition.metrics import breakdown, compare

    comparison = compare(left, right)
    before, after = breakdown(left), breakdown(right)
    labels = {
        "available": "Evidence available",
        "primary_at_1": "First choice in retrieval",
        "precision": "Relevant among offers",
        "positive_recall": "Found when warranted",
        "false_offer_rate": "Offered when unwarranted",
        "exact_quote": "Verbatim quotations",
        "only_target_text": "Only the intended passage",
    }

    def cell(value: dict) -> str:
        if not value["n"]:
            return "<td>—</td>"
        lo, hi = value["ci95"]
        return f"<td><b>{value['rate']:.1%}</b> ({value['count']}/{value['n']})<br><small>{lo:.1%} – {hi:.1%}</small></td>"

    def offer(r: dict) -> str:
        if "quote" not in r:
            return f"<p>{escape(r['outcome'].capitalize())}</p>"
        return f"<blockquote>{escape(r['quote'])}</blockquote><p>{escape(r['observation'])}</p>"

    names = [escape(rows[0]["variant"]) for rows in (left, right)]
    if left[0].get("selector") != right[0].get("selector"):
        names = [
            f"{name} · {escape(rows[0].get('selector') or 'retrieval only')}"
            for name, rows in zip(names, (left, right), strict=True)
        ]
    table = []
    for key, label in labels.items():
        delta = comparison["delta"].get(key)
        change = "—"
        if delta:
            lo, hi = delta["story_bootstrap95"]
            change = f"{100 * delta['change']:+.1f} pp<br><small>{lo * 100:+.1f} to {hi * 100:+.1f}</small>"
        table.append(
            f"<tr><th>{label}</th>{cell(before['rates'][key])}{cell(after['rates'][key])}<td>{change}</td></tr>"
        )
    groups = defaultdict(list)
    for a, b in paired(left, right):
        case_id = a["case_id"]
        if a["outcome"] not in VALID or b["outcome"] not in VALID:
            title = "Unresolved"
        elif case_id in comparison["regressions"]:
            title = "Regressions"
        elif case_id in comparison["wins"]:
            title = "Improvements"
        elif a["outcome"] == "wrong" or (
            a["outcome"] == "silent" and a["kind"] != "negative"
        ):
            title = "Neither succeeded"
        else:
            title = "Both succeeded"
        detail = f"""<details><summary>{escape(case_id)} · {escape(a["outcome"])} → {escape(b["outcome"])}</summary>
        <p>{escape(a["current"])}</p><small>Expected · {escape(a.get("expected", "Silence"))}</small>
        <section><article><b>{names[0]}</b>{offer(a)}</article><article><b>{names[1]}</b>{offer(b)}</article></section></details>"""
        groups[title].append(detail)
    sections = "".join(
        f"<h2>{title} ({len(groups[title])})</h2>" + "".join(groups[title])
        for title in (
            "Regressions",
            "Neither succeeded",
            "Improvements",
            "Both succeeded",
            "Unresolved",
        )
        if title in groups
    )
    return f"""<!doctype html><html lang="en"><meta charset="utf-8">
    <meta name="viewport" content="width=device-width,initial-scale=1"><title>Echo · Paired results</title>
    <style>body{{margin:auto;max-width:60rem;padding:2rem;background:#faf8f1;color:#233d35;font:16px/1.55 system-ui}}
    small{{color:#665b42}}h2{{font-size:20px;margin-top:2rem}}summary{{cursor:pointer;padding:12px 0}}
    details,td,th{{border-bottom:1px solid #d9d8cf}}p,blockquote{{white-space:pre-wrap}}div{{overflow:auto}}
    section{{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(300px,100%),1fr));gap:1rem;margin:15px 0}}
    article{{padding:20px;background:#fff;border-radius:10px}}blockquote{{margin:12px 0;font:19px/1.45 Georgia,serif}}
    table{{background:white;width:100%;border-collapse:collapse}}th,td{{text-align:left;padding:12px}}</style>
    <small>makth · Synthetic {escape(left[0]["split"])} cases</small>
    <h1>Echo comparison</h1><p>{len(left)} of 200 cases run per configuration.
    {comparison["valid_pairs"]} paired decisions. Errors by configuration · {before["errors"]} and {after["errors"]}.
    Missing and invalid decisions are excluded from selector rates.</p>
    <div><table><tr><th>Measure</th><th>{names[0]}</th><th>{names[1]}</th><th>Paired change</th></tr>
    {"".join(table)}</table></div>
    <p>Small figures show 95% Wilson intervals. Changes in percentage points use the same eligible cases and a 95% bootstrap interval by story. These labels score passage selection. Observation quality needs independent review.</p>
    <p>Candidate below target · {escape(", ".join(after["quality_checks"]["below_target"]) or "No measured shortfall")}</p>
    <p>Pending · {escape(", ".join(after["quality_checks"]["pending"]))}</p>{sections}</html>"""
