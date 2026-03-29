from collections import OrderedDict

from sqlalchemy import desc, select
from sqlalchemy.orm import Session

from app.db.models import ControlEvent, SensorReading
from app.schemas.data import SensorReadingCreate


def create_reading(
    db: Session, reading: SensorReadingCreate, ai_decision: bool
) -> SensorReading:
    sprinkler_on = (
        reading.sprinkler_on
        if reading.sprinkler_on is not None
        else reading.relay1_on or reading.relay2_on
    )
    db_item = SensorReading(
        node_id=reading.node_id,
        temperature=reading.temperature,
        humidity=reading.humidity,
        ammonia=reading.ammonia,
        soil_moisture=reading.soil_moisture,
        relay1_on=reading.relay1_on,
        relay2_on=reading.relay2_on,
        sprinkler_on=sprinkler_on,
        ai_decision=ai_decision,
        source_payload=reading.source_payload,
    )
    db.add(db_item)
    db.commit()
    db.refresh(db_item)
    return db_item


def get_latest_by_node(db: Session) -> list[SensorReading]:
    stmt = select(SensorReading).order_by(desc(SensorReading.created_at))
    rows = db.execute(stmt).scalars().all()
    grouped: OrderedDict[str, SensorReading] = OrderedDict()
    for row in rows:
        if row.node_id not in grouped:
            grouped[row.node_id] = row
    return list(grouped.values())


def get_history(db: Session, node_id: str | None = None, limit: int = 100) -> list[SensorReading]:
    stmt = select(SensorReading).order_by(desc(SensorReading.created_at)).limit(limit)
    if node_id:
        stmt = (
            select(SensorReading)
            .where(SensorReading.node_id == node_id)
            .order_by(desc(SensorReading.created_at))
            .limit(limit)
        )
    return list(reversed(db.execute(stmt).scalars().all()))


def get_training_frame(db: Session) -> list[SensorReading]:
    stmt = select(SensorReading).order_by(desc(SensorReading.created_at)).limit(5000)
    return db.execute(stmt).scalars().all()


def create_control_event(
    db: Session, node_id: str, command: str, applied: bool, notes: str | None, mode: str = "manual"
) -> ControlEvent:
    db_item = ControlEvent(
        node_id=node_id,
        mode=mode,
        command=command,
        applied=applied,
        notes=notes,
    )
    db.add(db_item)
    db.commit()
    db.refresh(db_item)
    return db_item
