from datetime import datetime

from pydantic import BaseModel


class ManualControlRequest(BaseModel):
    node_id: str
    sprinkler_on: bool
    notes: str | None = None


class ControlResponse(BaseModel):
    id: int
    node_id: str
    mode: str
    command: str
    applied: bool
    notes: str | None = None
    created_at: datetime

    class Config:
        from_attributes = True
