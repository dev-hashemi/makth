from fastapi import APIRouter, Depends
from app.auth.deps import get_current_user
from app.auth.db.models import User
from app.memory.user_model_updater import verify_quote_in_text
from app.memory.deps import get_user_model_repository
from app.memory.db.repository import UserModelRepository
from app.journals.deps import get_journal_repository
from app.journals.db.repository import JournalRepository
from app.memory.api.schemas.discoveries import (
    DiscoveriesResponse,
    JourneyStateResponse,
    PatternCardResponse,
    PatternExcerptResponse,
)

router = APIRouter(prefix="/discoveries", tags=["discoveries"])


@router.get("", response_model=DiscoveriesResponse, summary="Get Discoveries view payload")
async def get_discoveries(
    current_user: User = Depends(get_current_user),
    user_model_repo: UserModelRepository = Depends(get_user_model_repository),
    journal_repo: JournalRepository = Depends(get_journal_repository),
) -> DiscoveriesResponse:
    user_id = str(current_user.id)
    user_model = await user_model_repo.find_by_user_id(user_id)

    first_journal = await journal_repo.find_first_by_user(user_id)
    latest_journal = await journal_repo.find_latest_by_user(user_id)

    first_entry_date = (
        first_journal.created_at.strftime("%Y-%m-%d")
        if first_journal and first_journal.created_at
        else None
    )
    last_entry_date = (
        latest_journal.created_at.strftime("%Y-%m-%d")
        if latest_journal and latest_journal.created_at
        else None
    )

    model_version = user_model.version if user_model else 0
    patterns_response: list[PatternCardResponse] = []
    if user_model:
        sources = await journal_repo.excerpt_sources(
            user_id, {e.entry_id for pattern in user_model.patterns for e in pattern.source_excerpts}
        )
        for idx, p in enumerate(user_model.patterns):
            if not p.source_excerpts:
                continue
            excerpts_resp = [
                PatternExcerptResponse(
                    entryId=exc.entry_id,
                    quote=exc.quote,
                    entryDate=sources[exc.entry_id]["created_at"].date().isoformat(),
                )
                for exc in p.source_excerpts
                if verify_quote_in_text(exc.quote, sources.get(exc.entry_id, {}).get("content_text", ""))
            ]
            if len(excerpts_resp) != len(p.source_excerpts):
                continue
            patterns_response.append(
                PatternCardResponse(
                    id=f"pattern_{idx}_{model_version}",
                    description=p.description,
                    evidence=p.evidence,
                    excerpts=excerpts_resp,
                )
            )

    has_model_output = len(patterns_response) > 0
    journey_status = "active" if has_model_output else "empty"

    journey = JourneyStateResponse(
        status=journey_status,
        firstEntryDate=first_entry_date,
        lastEntryDate=last_entry_date,
    )

    return DiscoveriesResponse(
        status="ok",
        journey=journey,
        patterns=patterns_response,
    )

