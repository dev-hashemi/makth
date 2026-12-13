"""Synthetic-only benchmark. Never reads journals or app credentials by default."""

import argparse
import asyncio
import hashlib
import json
import random
import time
from pathlib import Path

import numpy as np

from app.ai.embeddings import Embeddings, Profile
from app.echo.passages import split, tokens
from app.echo.search import MemoryRepository, nearest

# Each row has a target, paraphrase, contrasting change, and surface-topic distractor.
CASES = """I took another shift because I feared letting my manager down.|I covered for Sam again to avoid disappointing him.|I finally refused an extra shift despite my manager's reaction.|The new shift starts at nine.
I rewrote my proposal all night to avoid criticism.|I kept revising a pitch out of fear of judgment.|This time I sent an imperfect proposal without revising.|The proposal includes drawings of a bridge.
I read old letters when I miss Dad.|Dad felt close again as I opened his envelopes.|I put away Dad's letters and sat with the sadness.|I posted a letter about a bill.
I felt lonely in a crowded concert hall.|At the festival I felt alone surrounded by strangers.|For once the crowd at the concert felt welcoming.|Tickets for the concert went on sale.
A walk by the river cleared my head after work.|Walking along the water lifted the stress of the office.|The river path failed to calm my racing thoughts today.|The river flooded the old path.
I checked the door lock six times before leaving.|Back upstairs again to make sure I locked up.|I trusted myself and left without checking the lock twice.|The door needs painting.
I lend my brother money and resent it later.|My sibling borrowed cash again and I am angry at myself.|I told my brother I could not lend him more money.|My brother wears glasses.
I cancel dinner with friends when I feel ashamed of my job.|I skipped a reunion to avoid career questions.|I told my friends about work over dinner without embarrassment.|Dinner was soup.
I hide my drawings because they feel too personal.|Nobody gets to see my sketches. They expose too much.|I shared a vulnerable drawing with a friend.|I bought drawing paper.
I stay up scrolling to postpone tomorrow.|I dread the morning so I keep reading my phone at midnight.|I put away my phone despite dreading tomorrow.|My phone needs charging.
I keep comparing my salary with my classmates.|What my old classmates earn makes me feel small.|I stopped asking former classmates about pay.|Our class photo arrived.
I avoid looking at my bank account when stressed.|Money worries keep me from opening the banking app.|Despite the worry I checked my bank balance.|The bank changed its logo.
Cooking with Mum makes me feel safe.|I found comfort in making bread beside my mother.|Cooking beside Mum felt tense today.|The bread is stale.
I apologize for asking basic questions at work.|I keep saying sorry when I need help from colleagues.|I asked my teammate for help without apologizing.|Our team changed offices.
I panic when a message goes unanswered.|Silence after my text made me assume the worst.|I waited calmly for their reply this time.|The messaging app updated.
I miss having a quiet hour to read on Sundays.|I long for my old weekend reading ritual.|I finally reclaimed Sunday mornings for books.|The library closes on Sunday.
I take criticism of my music personally.|A comment about my song felt like an attack on me.|I welcomed feedback about my music today.|I listened to music on the bus.
I rush to fix every disagreement between my parents.|I was mediating another family argument again.|I let my parents resolve their own fight.|My parents bought a sofa.
I postpone starting a new project until everything is perfect.|Planning endlessly still keeps me from getting started.|I started building before the plan was finished.|The project is funded.
I feel guilty resting when there is laundry to do.|I can't relax while chores are unfinished.|Today I rested even with a full laundry basket.|The washing machine broke.
I keep quiet in meetings because I'm afraid of sounding foolish.|I swallowed an idea during the team call fearing ridicule.|I spoke up even though my suggestion might sound silly.|The meeting was postponed.
I lose track of time when gardening.|Hours disappear when I tend my plants.|I felt impatient in the garden this afternoon.|The garden fence is blue.
I feel responsible for everyone's mood on holiday.|Organizing the trip makes me worry about everyone's happiness.|I let each traveler look after their own fun.|The train to the coast is late.
I feel homesick whenever I smell cardamom.|The scent of cardamom brought a wave of longing for home.|Today that familiar spice made me feel at home here.|Cardamom prices went up.
I avoid opening my inbox after a mistake.|I dread reading email after getting something wrong.|I faced the messages about my error right away.|A newsletter landed in my inbox.""".splitlines()
NOISE = [
    "Breakfast was toast.",
    "I bought two pears.",
    "It rained on the way back.",
    "The kettle is still leaking.",
    "A neighbor painted the wall.",
    "I took the tram.",
    "I changed the sheets.",
    "The sky was clear.",
    "A cat slept by the gate.",
    "The shop was busy.",
]


NEGATIVES = [
    "The replacement shift key on my laptop finally fits.",
    "A planning proposal for a bridge passed its vote.",
    "Dad mailed my tax documents.",
    "The concert tickets arrived in a blue envelope.",
    "The river rose a foot last night.",
    "The locksmith sent the invoice.",
    "My brother bought a money clip.",
    "I paid for dinner with a voucher.",
    "The drawing class has moved to Thursday.",
    "The battery on my phone is swollen.",
    "Our school needs a new roof.",
    "I sat on the bank of the canal.",
    "I measured flour for the sourdough.",
    "We transferred our files to a new server at work.",
    "I tested text notifications on the spare phone.",
    "The bookcase fits the alcove.",
    "The music shop offers guitar repairs.",
    "My parents forwarded a train timetable.",
    "I read a project funding announcement.",
    "The washing machine manual is in the drawer.",
    "The meeting link has expired.",
    "I measured the garden fence.",
    "The hotel has a swimming pool.",
    "The spice jar needs a new lid.",
    "My email signature has a typo.",
]


def corpus():
    rng = random.Random(20)
    entries = []
    queries = []
    for i, line in enumerate(CASES):
        target, near, change, distractor = line.split("|")
        for n in range(5):
            entries.append(" ".join(rng.choices(NOISE, k=n + 1)))
        sep = ["\n", " ", "\n\n"][i % 3]
        text = sep.join(
            [
                *rng.choices(NOISE, k=(100 if i % 7 == 0 else i % 5)),
                target,
                *rng.choices(NOISE, k=3),
            ]
        )
        key = len(entries)
        entries.append(text)
        entries.append(distractor)
        entries.append(" ".join(rng.choices(NOISE, k=7)))
        for kind, q in zip(("near", "change"), (near, change)):
            queries.append((i, kind, q, key, target))
        queries.append(
            (
                i,
                "negative",
                NEGATIVES[i],
                None,
                None,
            )
        )
    return entries, queries


def record(key, matrix):
    return {"entry": key, "revision": "test", "vectors": matrix.astype("<f4").tobytes()}


async def run(args, letter):
    modes = [
        "whole",
        "fixed",
        "paragraph",
        "groups",
        "semantic",
        "structure",
        "structure",
        "sentence",
    ]
    mode = modes[ord(letter) - 65]
    ctx = letter in "GH"
    provider = args.provider
    model = "voyage-context-4" if ctx else "voyage-4-large"
    if provider == "mock":
        model = "mock"
    if provider in ("openrouter", "perplexity"):
        if not ctx:
            raise ValueError("Use G or H for contextual Perplexity")
        model = ("perplexity/" if provider == "openrouter" else "") + args.model
    p = Profile(
        provider=provider,
        model=model,
        dimensions=args.dimensions,
        mode="contextual" if ctx else "independent",
        chunker=mode,
        target=args.target,
        query_mode=args.query,
    )
    client = Embeddings(p)
    entries, queries = corpus()
    passages = []
    started = time.perf_counter()
    cache = Path(args.cache)
    cache.mkdir(exist_ok=True, parents=True)

    async def embed(docs, query=False):
        key = hashlib.sha256(json.dumps([p.key, docs, query]).encode()).hexdigest()
        path = cache / (key + ".npz")
        if path.exists():
            with np.load(path) as data:
                return [data[k] for k in data.files]
        out = (
            [await client.embed_queries(docs)]
            if query
            else await client.embed_documents(docs)
        )
        np.savez(path, *out)
        return out

    for text in entries:
        parts = split(
            text, args.target, 160, "sentence" if mode == "semantic" else mode
        )
        strings = [s.read(text) for s in parts]
        if mode == "semantic":
            vectors = (await embed([strings]))[0]
            combined = [strings[0]]
            for i, s in enumerate(strings[1:], 1):
                if vectors[i - 1] @ vectors[i] < 0.45 or tokens(combined[-1] + s) > 160:
                    combined.append(s)
                else:
                    combined[-1] += " " + s
            strings = combined
        passages.append(strings)
    vectors = await embed(passages)
    repo = MemoryRepository([record(i, m) for i, m in enumerate(vectors)])
    selected = [q for q in queries if (q[0] >= 15) == (args.split == "heldout")]
    texts = [q[2] for q in selected]
    questions = (
        (await embed(texts, True))[0]
        if args.query == "query"
        else np.vstack(await embed([[x] for x in texts]))
    )
    t = time.perf_counter()
    matches = await nearest(repo, questions, 10)
    elapsed = time.perf_counter() - t
    ranks = []
    failures = []
    negatives = []
    for (i, kind, q, key, target), results in zip(selected, matches):
        if key is None:
            negatives.append(results[0][0])
            continue
        rank = next(
            (
                r
                for r, (_, entry, _, idx) in enumerate(results, 1)
                if entry == key and target in passages[entry][idx]
            ),
            0,
        )
        ranks.append(rank)
        if not rank or rank > 5:
            failures.append([i, kind, rank])
    n = len(ranks)
    print(
        json.dumps(
            {
                "config": letter,
                "profile": p.model_dump(),
                "split": args.split,
                "entries": len(entries),
                "positives": n,
                "negative_top_scores": negatives,
                "recall5": sum(0 < r <= 5 for r in ranks) / n,
                "recall10": sum(r > 0 for r in ranks) / n,
                "mrr": sum(1 / r for r in ranks if r) / n,
                "precision5": sum(0 < r <= 5 for r in ranks) / (5 * n),
                "misses": failures,
                "tokens_reported_this_run": client.tokens,
                "estimated_usd": client.tokens
                * (0.02 if model.endswith("0.6b") else 0.12)
                / 1_000_000,
                "profile_key": p.key,
                "bytes": sum(x.nbytes for x in vectors),
                "seconds": time.perf_counter() - started,
                "search_ms": elapsed * 1000 / len(questions),
            }
        ),
        flush=True,
    )


async def main():
    parser = argparse.ArgumentParser()
    parser.add_argument(
        "--provider",
        choices=["mock", "voyage", "perplexity", "openrouter"],
        default="mock",
    )
    parser.add_argument("--model", default="pplx-embed-v2-context-9b")
    parser.add_argument("--configs", default="ABCDEFGH")
    parser.add_argument(
        "--split", choices=["development", "heldout"], default="development"
    )
    parser.add_argument("--cache", default=".cache/echo")
    parser.add_argument("--target", type=int, default=80)
    parser.add_argument("--dimensions", type=int, default=1024)
    parser.add_argument("--query", choices=["query", "document"], default="query")
    args = parser.parse_args()
    for c in args.configs:
        await run(args, c)
    for n in [100, 1000, 10000]:
        a = np.random.default_rng(20).standard_normal(
            (n, args.dimensions), dtype=np.float32
        )
        a /= np.linalg.norm(a, axis=1, keepdims=True)
        repo = MemoryRepository([record(i, a[i : i + 5]) for i in range(0, n, 5)])
        start = time.perf_counter()
        await nearest(repo, a[:5])
        print(
            json.dumps(
                {
                    "passages": n,
                    "bytes": a.nbytes,
                    "five_query_ms": 1000 * (time.perf_counter() - start),
                }
            )
        )


if __name__ == "__main__":
    asyncio.run(main())
