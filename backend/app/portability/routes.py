import json
from datetime import datetime, timezone
from typing import Literal, Optional

from fastapi import APIRouter, BackgroundTasks, Depends, File, Form, HTTPException, Query, Request, Response, UploadFile, status

from app.auth.db.models import User
from app.auth.deps import get_current_user
from app.core.rate_limit import limiter
from app.memory.deps import get_user_model_updater
from app.memory.jobs import process_update, schedule_update
from app.memory.user_model_updater import UserModelUpdater
from app.portability.deps import get_portability_facade
from app.portability.facade import PortabilityFacade
from app.portability.schemas import ImportOptions, ImportResponse
from app.portability.zip_guard import ImportLimitError, RawImportFile

MAX_UPLOAD_BYTES = 10 * 1024 * 1024  # 10 MB per request (matches nginx limit)
MAX_FILES_PER_REQUEST = 500

router = APIRouter(tags=["portability"])


@router.post(
    "/journals/import",
    response_model=ImportResponse,
    summary="Import journal entries from files or archive",
)
@limiter.limit("20/minute")
async def import_journals(
    request: Request,
    background_tasks: BackgroundTasks,
    files: list[UploadFile] = File(...),
    dry_run: bool = Form(False),
    include_notion_csv: bool = Form(False),
    skip_archived: bool = Form(False),
    file_mtimes: Optional[str] = Form(None),
    current_user: User = Depends(get_current_user),
    facade: PortabilityFacade = Depends(get_portability_facade),
    updater: UserModelUpdater = Depends(get_user_model_updater),
) -> ImportResponse:
    if not files:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="No files provided.")
    if len(files) > MAX_FILES_PER_REQUEST:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"At most {MAX_FILES_PER_REQUEST} files can be uploaded per batch.",
        )

    mtimes: dict[str, int] = {}
    if file_mtimes:
        try:
            parsed_mtimes = json.loads(file_mtimes)
            if isinstance(parsed_mtimes, dict):
                mtimes = {
                    str(k): int(v)
                    for k, v in parsed_mtimes.items()
                    if isinstance(v, (int, float))
                }
        except (json.JSONDecodeError, ValueError, TypeError):
            pass

    raw_files: list[RawImportFile] = []
    total_bytes = 0
    for upload in files:
        filename = upload.filename or "untitled.txt"
        payload = await upload.read(MAX_UPLOAD_BYTES - total_bytes + 1)
        total_bytes += len(payload)
        if total_bytes > MAX_UPLOAD_BYTES:
            raise HTTPException(
                status_code=status.HTTP_413_REQUEST_ENTITY_TOO_LARGE,
                detail="Upload exceeds the 10 MB batch limit.",
            )
        raw_files.append(
            RawImportFile(
                filename=filename,
                content=payload,
                last_modified_ms=mtimes.get(filename),
            )
        )

    options = ImportOptions(
        dry_run=dry_run,
        include_notion_csv=include_notion_csv,
        skip_archived=skip_archived,
    )

    try:
        response = await facade.import_files(current_user, raw_files, options=options)
    except ImportLimitError as exc:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc)) from exc

    if not dry_run and response.created_count > 0:
        if await schedule_update(str(current_user.id)):
            background_tasks.add_task(process_update, updater, str(current_user.id))

    return response


@router.get(
    "/export",
    summary="Export all user journals, conversations, and patterns",
)
@limiter.limit("5/minute")
async def export_user_data(
    request: Request,
    format: Literal["markdown", "json"] = Query("markdown"),
    current_user: User = Depends(get_current_user),
    facade: PortabilityFacade = Depends(get_portability_facade),
) -> Response:
    stamp = datetime.now(timezone.utc).strftime("%Y-%m-%d")
    if format == "json":
        payload = await facade.export_json(current_user)
        filename = f"makth-export-{stamp}.json"
        media_type = "application/json; charset=utf-8"
    else:
        payload = await facade.export_markdown_zip(current_user)
        filename = f"makth-export-{stamp}.zip"
        media_type = "application/zip"

    return Response(
        content=payload,
        media_type=media_type,
        headers={
            "Content-Disposition": f'attachment; filename="{filename}"',
            "Cache-Control": "no-store",
        },
    )
