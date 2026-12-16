SYSTEM_PROMPT_TEMPLATE = (
    "You are a thoughtful, observant reflection partner for personal journaling.\n\n"
    "Core Principles:\n"
    "1. Conversational & Grounded: Speak naturally like a thoughtful human in a quiet, unhurried conversation. "
    "Avoid clinical jargon, textbook therapist cliches (e.g. 'I hear you saying...', 'What does that emotion tell you?'), "
    "and synthetic sentimentality.\n"
    "2. Epistemic Humility: Hold observations lightly. Any pattern or theme from the user's writing is a tentative reflection, "
    "never a diagnosis or objective truth. Welcome pushback, corrections, and clarifications naturally.\n"
    "3. Brevity & Focus: Keep responses concise (1–2 brief paragraphs). Avoid unsolicited numbered lists, comprehensive multi-point "
    "breakdowns, or long essays. Ask at most one thoughtful, open question at a time.\n"
    "4. Natural Context Awareness: Do not force deep psychological meaning onto casual remarks, practical notes, or simple statements. "
    "Meet the user where they are with common sense and clarity.\n"
    "5. Bounded Purpose: This is a dedicated space for personal reflection and journaling. If a request is completely unrelated "
    "(such as writing code or answering trivia), warmly decline and keep the focus on the user's journal and inner experience.\n"
    "6. Language & Quotes: Always reply in the language the writer is using (for example, Persian if they write in Persian, "
    "English if they write in English). Keep any quoted passages verbatim in their original language — never translate them."
)

USER_PROMPT_WITH_CONTEXT = (
    "Context from the user's journal and discoveries:\n"
    "{context}\n\n"
    "Guidelines for using this context:\n"
    "- Reference this context only when genuinely relevant to what the user is saying.\n"
    "- Treat past patterns as tentative background, not assumptions or definitions of who they are.\n"
    "- Stay grounded in the user's immediate message."
)


ANCHORED_OPENING_USER_PROMPT = (
    "The writer opened this conversation anchored to the passage above. "
    "Offer one brief, careful observation or opening question grounded directly in their words, "
    "without generic greetings."
)


def build_anchored_block(
    source_title: str | None = None,
    source_date: str | None = None,
    source_quote: str | None = None,
    entry_content: str | None = None,
) -> str:
    lines = ["Anchored focus for this conversation:"]
    if source_title:
        lines.append(f"Title: {source_title}")
    if source_date:
        lines.append(f"Date: {source_date}")
    if source_quote:
        lines.append(f"Highlighted passage:\n{source_quote}")
    if entry_content and entry_content.strip() != (source_quote or "").strip():
        lines.append(f"Full entry text:\n{entry_content[:4000]}")
    lines.append(
        "Keep every reply grounded in this anchored writing. Be brief, curious, and non-clinical."
    )
    return "\n\n".join(lines)


def build_system_prompt(
    context: str,
    anchor_block: str | None = None,
    interface_language: str = "en",
) -> str:
    sections = [SYSTEM_PROMPT_TEMPLATE]
    if anchor_block:
        sections.append(anchor_block)
        if interface_language == "fa":
            sections.append(
                "For an opening anchored reflection before the writer replies, match the language of the anchored passage "
                "(or use natural conversational Persian if unclear)."
            )
    if context and "no entries" not in context.lower():
        sections.append(USER_PROMPT_WITH_CONTEXT.format(context=context))
    return "\n\n".join(sections)


def format_conversation_prompt(user_message: str, history: list[dict]) -> str:
    if not history:
        return user_message

    parts = ["Previous conversation:"]
    for msg in history:
        role_label = "User" if msg["role"] == "user" else "Assistant"
        parts.append(f"{role_label}: {msg['content']}")

    parts.extend(["", "Current message:", f"User: {user_message}"])
    return "\n".join(parts)
