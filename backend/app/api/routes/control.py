from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from app.core.config import settings
from app.core.security import get_current_admin
from app.db.database import get_db
from app.schemas.control import ControlResponse, ManualControlRequest
from app.services.repository import create_control_event

router = APIRouter(prefix="/control", tags=["control"])


@router.post("/manual", response_model=ControlResponse)
def manual_control(
    payload: ManualControlRequest,
    db: Session = Depends(get_db),
    _: str = Depends(get_current_admin),
):
    command = "ON" if payload.sprinkler_on else "OFF"
    applied = bool(settings.esp32_control_url)
    notes = payload.notes or (
        f"Queued for ESP32 endpoint {settings.esp32_control_url}"
        if settings.esp32_control_url
        else "Saved locally. Configure ESP32_CONTROL_URL to forward commands."
    )
    event = create_control_event(
        db=db,
        node_id=payload.node_id,
        command=command,
        applied=applied,
        notes=notes,
    )
    return event
