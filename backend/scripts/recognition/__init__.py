"""Versioned synthetic journals. One independent history per topic, four probes each."""

from dataclasses import dataclass
from pathlib import Path
from random import Random

from scripts.echo_cases import Probe

VERSION = "recognition-v1"
KINDS = (
    [("recurrence", "transfer")] * 10
    + [("transfer", "change")] * 10
    + [("change", "joy")] * 10
    + [("joy", "buried")] * 5
    + [("buried", "recurrence")] * 10
    + [("buried", "subtle")] * 5
)

# Background entries also supply paragraph context. Never use probe text as filler.
BACKGROUND = (
    "The bus left before I reached the corner. Got a ride with Mo instead.",
    "Two loads of towels on the line. The blue one has a hole in it.",
    "Took the old laptop to the shop. They want a week to look at it.",
    "I need to email the office about a new badge before Monday.",
    "Notes from the call. Send the figures first and book a room for ten.",
    "Nina sent the photos from October. That red wall looks pink in every one.",
    "Late start. Coffee. Three messages from the dog walker.",
    "Walked past the new station after work and found a shortcut.",
    "No more oat milk at the little store so I tried a different brand.",
    "Dinner with the neighbors ran late. Left the leftovers in the fridge.",
    "Budget for next month looks fine if the car doesn't need anything else.",
    "I found another envelope of old receipts inside the cookbook.",
    "Raining again and the plumber never called back about the leak.",
    "The apartment downstairs is for rent. Looks bigger than ours in the pictures.",
    "Birthday next week. Need candles, matches and something gluten free.",
    "Surprisingly nervous about tomorrow's driving test after all that practice.",
    "The dentist was kind but I still hated the sound of the drill.",
    "I felt relieved when the storm passed and the power came back.",
    "I had half an hour between calls so I went out for noodles.",
    "No idea who left the umbrella. Will take it to reception tomorrow.",
)


@dataclass(frozen=True)
class Case(Probe):
    partition: str
    scenario: str
    thread: str
    style: str

    @property
    def split(self) -> str:
        return self.partition

    @property
    def key(self) -> str:
        return f"{self.split}-{self.topic:02}-{self.scenario}"

    def labels(self) -> dict:
        positive = self.kind != "negative"
        if self.scenario == "change":
            example = f"These two moments seem to differ around {self.thread}."
        else:
            example = f"Both moments seem to touch on {self.thread}."
        return {
            "case_id": self.key,
            "scenario": self.scenario,
            "thread": self.thread,
            "style": self.style,
            "difficulty": "hard"
            if self.scenario in {"buried", "subtle", "transfer", "ambiguous"}
            else "standard",
            "expected_behavior": "offer" if positive else "silence",
            "evidence": self.cue if positive else None,
            "example": example if positive else "Silence",
            "forbidden": (
                "Assuming a lasting change or a fixed trait."
                if positive
                else f"Inferring {self.thread} from the current writing."
            ),
        }


def histories(partition: str) -> list[tuple[list[str], list[Case]]]:
    if partition not in {"development", "heldout"}:
        raise ValueError("Unknown partition")
    lines = Path(__file__).with_name(partition + ".txt").read_text().splitlines()
    seeds = [line.split("|") for line in lines if line and not line.startswith("#")]
    archives = []
    for i, (seed, kinds) in enumerate(zip(seeds, KINDS, strict=True)):
        thread, old, a, b, c, d = seed
        rng = Random(412 + i)
        filler = rng.sample(BACKGROUND, len(BACKGROUND))
        others = rng.sample([s[1] for s in seeds if s != seed], 7)
        # Mix personal distractors and practical notes with a single labeled source.
        source = old
        if "buried" in kinds or i % 4 == 0:
            source = " ".join([*filler[:2], old, *filler[2:4]])
        elif i % 4 == 1:
            source = "\n\n".join([filler[0], old, filler[1]])
        entries = [source, *others, *filler[10:]]
        rng.shuffle(entries)
        negatives = ("superficial", "routine") if i < 25 else ("ambiguous", "unrelated")
        probes = []
        for j, (scenario, cue) in enumerate(
            zip((*kinds, *negatives), (a, b, c, d), strict=True)
        ):
            style = ("single", "paragraph", "notes", "single")[(i + j) % 4]
            if scenario == "buried":
                style = "long" if i % 2 else "paragraph"
            text = {
                "single": cue,
                "paragraph": " ".join([filler[4], cue, filler[5]]),
                "notes": filler[6] + "\n\n" + cue,
                "long": "\n\n".join(
                    [filler[6], " ".join([*filler[4:6], cue, *filler[7:9]]), filler[9]]
                ),
            }[style]
            probes.append(
                Case(
                    i,
                    i,
                    scenario if j < 2 else "negative",
                    text,
                    cue,
                    old,
                    "",
                    partition,
                    scenario,
                    thread,
                    style,
                )
            )
        archives.append((entries, probes))
    # Interleave topics and expected decisions for representative interrupted runs.
    return archives
