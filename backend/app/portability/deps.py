from fastapi import Depends

from app.journals.config import JournalModuleConfig
from app.journals.db.repository import JournalRepository
from app.journals.db.tag_repository import TagRepository
from app.journals.deps import get_journal_config, get_journal_repository, get_tag_repository
from app.memory.db.repository import UserModelRepository
from app.memory.deps import get_user_model_repository
from app.portability.facade import PortabilityFacade


def get_portability_facade(
    journal_repository: JournalRepository = Depends(get_journal_repository),
    tag_repository: TagRepository = Depends(get_tag_repository),
    user_model_repository: UserModelRepository = Depends(get_user_model_repository),
    journal_config: JournalModuleConfig = Depends(get_journal_config),
) -> PortabilityFacade:
    """Get portability facade with injected repositories."""
    return PortabilityFacade(
        journal_repository=journal_repository,
        tag_repository=tag_repository,
        user_model_repository=user_model_repository,
        journal_config=journal_config,
    )
