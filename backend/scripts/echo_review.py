"""Render a local, self-contained review of synthetic Echo results."""

import argparse
import json
from html import escape
from pathlib import Path

from scripts.echo_quality import summary


def category(row: dict) -> str:
    negative = row["kind"] == "negative"
    match row["outcome"]:
        case "wrong":
            return "False offers" if negative else "Wrong connections"
        case "silent":
            return "Correct silence" if negative else "Missed connections"
        case "relevant":
            return (
                "Primary matches"
                if row["expected"] in row["quote"]
                else "Related matches"
            )
        case "error":
            return "Errors"
        case _:
            return "Retrieval misses" if row.get("rank") == 0 else ""


def score_row(label: str, rows: list[dict]) -> str:
    values = summary(rows)

    def rate(key: str) -> str:
        return "—" if values[key] is None else f"{values[key]:.1%}"

    return f"""<tr><th>{escape(label)}</th><td>{len(rows)}</td>
<td>{rate("offer_precision")}</td><td>{rate("positive_recall")}</td>
<td>{rate("false_offer_rate")}</td><td>{values["errors"]}</td><td>{values["untested"]}</td></tr>"""


def render(rows: list[dict]) -> str:
    groups: dict[str, list[str]] = {}
    for r in rows:
        group = category(r)
        if not group:
            continue
        label = (
            f"{r['split']} · writer {r['writer']} · topic {r['topic']} · {r['kind']}"
        )
        if r.get("rank") == 0:
            label += " · primary missed"
        items = "".join(
            f"<li><b>{escape(pair['current'])}</b> → {escape(' '.join(pair['past']))} (grade {grade})</li>"
            for pair, grade in zip(r["candidates"], r["grades"], strict=True)
        )
        outcome = "".join(
            f"<p><b>{key.title()}</b><br>{escape(r[key])}</p>"
            for key in ("error", "quote", "observation")
            if key in r
        )
        groups.setdefault(
            group, []
        ).append(f"""<details><summary>{escape(label)}</summary>
<p><b>Current entry</b><br>{escape(r["current"])}</p>
<p><b>Expected</b><br>{escape(r.get("expected", "Silence"))}</p>
{outcome}<ol>{items}</ol></details>""")
    scores = "".join(
        score_row(name, [r for r in rows if r["split"] == name])
        for name in ("heldout", "development")
    ) + score_row("All", rows)
    links = []
    sections = []
    for i, (name, cases) in enumerate(sorted(groups.items())):
        links.append(f'<a href="#group{i}">{name} ({len(cases)})</a>')
        sections.append(f'<h2 id="group{i}">{name} ({len(cases)})</h2>{"".join(cases)}')
    return (
        """<!doctype html><html lang="en"><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1"><title>Echo review</title>
<style>body{max-width:60rem;margin:3rem auto;padding:1rem;font:17px/1.5 system-ui;color:#193432;background:#faf9f4}
summary{cursor:pointer;padding:1rem 0}details{border-top:1px solid #bbc8be}li{margin:1rem}p{white-space:pre-wrap}
div{overflow:auto}table{width:100%;border-collapse:collapse}th,td{text-align:right;padding:.6rem;border-bottom:1px solid #bbc8be}
th:first-child{text-align:left}a{display:inline-block;color:#155851;margin:.25rem 1rem .25rem 0}</style>
<h1>Echo review</h1><div><table><tr><th>Split</th><th>Cases</th><th>Precision</th><th>Recall</th>
<th>False offer rate</th><th>Errors</th><th>Untested</th></tr>"""
        + scores
        + """</table></div>
<p>Precision measures how many offers matched a labeled passage. Recall measures how often Echo found a labeled match when one existed. False offer rate measures how often Echo spoke when silence was expected. Rates exclude errors and untested cases.</p>
<p>Grade 2 marks the intended pair. Grade 1 marks a weaker connection. Grade 0 means no labeled match. Observation quality needs separate review.</p>"""
        + "".join(links + sections)
        + "</html>"
    )


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("report", type=Path)
    parser.add_argument("--blind", action="store_true")
    parser.add_argument("--against", type=Path)
    parser.add_argument("--sample", type=int, default=30)
    parser.add_argument("--seed", type=int, default=20)
    parser.add_argument("--ratings", nargs="+", type=Path)
    args = parser.parse_args()
    if args.blind:
        from scripts.recognition.review import assess, pack, render_blind
        from scripts.recognition.runner import read_rows

        bundle = pack(
            read_rows(args.report),
            read_rows(args.against) if args.against else None,
            args.sample,
            args.seed,
        )
        if args.ratings:
            if len(args.ratings) > 2:
                parser.error("Supply one or two independent ratings files")
            print(
                json.dumps(
                    assess(bundle, [json.loads(p.read_text()) for p in args.ratings]),
                    indent=2,
                )
            )
        else:
            print(render_blind(bundle))
        raise SystemExit
    if args.ratings:
        parser.error("Use --blind with --ratings")
    if args.against:
        from scripts.recognition.review import comparison_html
        from scripts.recognition.runner import read_rows

        print(comparison_html(read_rows(args.report), read_rows(args.against)))
    else:
        print(
            render([json.loads(line) for line in args.report.read_text().splitlines()])
        )
