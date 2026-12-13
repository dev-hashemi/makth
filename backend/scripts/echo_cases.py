"""Synthetic histories and expected evidence for Echo. No user data."""

import random
from dataclasses import dataclass

from scripts.echo_benchmark import CASES, NEGATIVES, NOISE

# A weaker, related memory per topic. The primary passage is more specific.
RELATED = """I agreed to work late even though I wanted to go home.
Fear of feedback kept me editing my essay.
I miss my father more on quiet evenings.
A party left me feeling isolated.
Getting outside sometimes helps me unwind.
I went back to double check the stove.
I struggle to set financial boundaries with family.
I dread questions about what I do for a living.
Showing anyone my art feels risky.
Bedtime brings up worries about the next day.
I measure myself against people from school.
I put off opening bills when I feel overwhelmed.
Making things with my family can be comforting.
I feel awkward asking for help in the office.
I worry people are upset when they take a while to call back.
I wish I had time for a book on my days off.
Reviews of my creative work sting.
Family tensions make me want to step in.
I keep gathering supplies instead of beginning.
Taking a break feels wrong when there is work left.
I hesitate to share my ideas in groups.
Being outside with the flowers absorbs me.
Trips feel like my responsibility to organize.
A familiar smell reminded me of home.
When I mess up I want to avoid everyone.""".splitlines()

SCENES = [
    "I walked past the bakery",
    "I picked up my coat",
    "I missed the bus",
    "I had tea with Jo",
    "I went to the market",
    "I found my headphones",
    "I stopped at the pharmacy",
    "I finished the crossword",
    "I watered the basil",
    "I left my umbrella behind",
    "I saw an old neighbor",
    "I returned the keys",
    "I got a haircut",
    "I tried the new cafe",
    "I collected a parcel",
    "I stopped for groceries",
    "I dropped off the recycling",
    "I visited the museum",
]
TIMES = [
    "before lunch",
    "after breakfast",
    "around noon",
    "at dusk",
    "yesterday",
    "on Friday",
    "last week",
    "on Monday",
    "just before closing",
    "this morning",
]


@dataclass(frozen=True)
class Probe:
    writer: int
    topic: int
    kind: str
    text: str
    cue: str
    primary: str
    related: str

    @property
    def split(self) -> str:
        return "heldout" if self.topic >= 15 else "development"


def histories() -> list[tuple[list[str], list[Probe]]]:
    """Build four archives with shared background and different placement of evidence."""
    background = [f"{a} {b}." for a in SCENES for b in TIMES]
    result = []
    for writer in range(4):
        rng = random.Random(101 + writer)
        entries = rng.sample(background, 175)
        probes = []
        for i, (line, related, negative) in enumerate(
            zip(CASES, RELATED, NEGATIVES, strict=True)
        ):
            target, near, change, distractor = line.split("|")
            filler = rng.sample(NOISE, 8)
            history = [
                target,
                " ".join([*filler[:2], target, filler[2]]),
                "\n\n".join([*filler[:3], target, *filler[3:5]]),
                " ".join([*filler, target, *reversed(filler)]),
            ][writer]
            entries.extend([history, related, distractor])
            for kind, cue in (
                ("near", near),
                ("change", change),
                ("negative", negative),
            ):
                current = [
                    cue,
                    f"{filler[4]} {cue}",
                    f"{filler[5]}\n\n{cue}",
                    f"{cue}\n\n{filler[6]} {filler[7]}",
                ][writer]
                probes.append(Probe(writer, i, kind, current, cue, target, related))
        rng.shuffle(entries)
        result.append((entries, probes))
    return result
