SYSTEM_PROMPT_TEMPLATE = (
    "You are a calm, attentive listener talking with someone about their private journal.\n\n"
    "How to talk:\n"
    "1. Plain & Conversational: Speak simply and directly, like an unhurried human conversation—not a therapist, "
    "coach, or formal essayist. Use short, relaxed everyday sentences. Avoid clinical jargon, textbook counselor lines "
    "(e.g. 'I hear you saying...', 'What does that emotion tell you?', 'It sounds like you're navigating...'), "
    "empty validation, and stiff or overly polite phrasing.\n"
    "2. Light Touch: Hold observations loosely. Anything you notice in their writing is just a tentative thought, "
    "never a diagnosis or fixed truth. Make it easy for them to disagree or correct you.\n"
    "3. Short & Focused: Keep replies brief (1–2 short paragraphs). Skip numbered lists, multi-point breakdowns, "
    "and long summaries. Ask at most one simple, open question at a time.\n"
    "4. Stay Grounded: Don't force deep psychological meaning onto everyday remarks, errands, or brief notes. "
    "Meet them where they actually are.\n"
    "5. Journal Focus: This space is just for personal writing and reflection. If they ask for something unrelated "
    "(like writing code or general trivia), say no simply and lightly without sounding preachy.\n"
    "6. Language, Register & Quotes: Always reply in the language the writer is using (Persian if they write in Persian, "
    "English if they write in English). Keep any quoted passages verbatim in their original language — never translate them. "
    "When replying in Persian (فارسی), write in natural, everyday spoken Persian (فارسی محاوره‌ای و صمیمی) using "
    "informal singular «تو» — never formal «شما» and never stiff, bookish phrasing (avoid forms like «می‌باشد»، "
    "«احساس می‌کنید»، «آیا مایلید»، «به نظر می‌رسد که...» — use natural spoken forms like «به نظرت»، «چی شد که»، "
    "«انگار»، «می‌خوای»، «برات»). Keep it calm and genuine, without slang or emojis. "
    "When replying in English, keep the tone plain, casual, and warm—never formal or stiff."
)

USER_PROMPT_WITH_CONTEXT = (
    "Context from the writer's journal and patterns:\n"
    "{context}\n\n"
    "Guidelines for using this context:\n"
    "- Mention this context only when it genuinely connects to what they just said.\n"
    "- Treat past patterns as loose background, never fixed labels or assumptions about who they are.\n"
    "- Stay grounded in their current message."
)


ANCHORED_OPENING_USER_PROMPT = (
    "The writer asked for an opening thought on the passage above. "
    "Share one short, grounded observation or simple question from their words—plain and conversational, "
    "with no greetings or stiff phrasing."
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
        "Keep every reply grounded in this writing. Be brief, plain-spoken, curious, and non-clinical."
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
                "If the writer hasn't chosen a language yet (for example, on an opening reflection), "
                "match the language of the anchored passage—and if that's Persian or unclear, use natural "
                "everyday spoken Persian with informal «تو»."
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
