from __future__ import annotations

from pathlib import Path

import joblib
import pandas as pd
from sklearn.linear_model import LogisticRegression
from sklearn.metrics import accuracy_score
from sklearn.model_selection import train_test_split
from sklearn.pipeline import Pipeline
from sklearn.preprocessing import StandardScaler

from app.db.models import SensorReading

MODEL_DIR = Path(__file__).resolve().parents[2] / "data"
MODEL_PATH = MODEL_DIR / "sprinkler_model.joblib"
META_PATH = MODEL_DIR / "sprinkler_model_meta.joblib"

DEFAULT_VERSION = "bootstrap-v1"


def bootstrap_dataset() -> pd.DataFrame:
    rows = [
        {"temperature": 28.0, "humidity": 72.0, "sprinkler_on": 0},
        {"temperature": 29.5, "humidity": 69.0, "sprinkler_on": 0},
        {"temperature": 31.0, "humidity": 63.0, "sprinkler_on": 0},
        {"temperature": 33.5, "humidity": 58.0, "sprinkler_on": 1},
        {"temperature": 35.0, "humidity": 55.0, "sprinkler_on": 1},
        {"temperature": 36.2, "humidity": 51.0, "sprinkler_on": 1},
        {"temperature": 37.8, "humidity": 48.0, "sprinkler_on": 1},
        {"temperature": 32.0, "humidity": 66.0, "sprinkler_on": 0},
        {"temperature": 34.2, "humidity": 53.0, "sprinkler_on": 1},
        {"temperature": 30.0, "humidity": 75.0, "sprinkler_on": 0}
    ]
    return pd.DataFrame(rows)


def bootstrap_model() -> None:
    MODEL_DIR.mkdir(parents=True, exist_ok=True)
    if MODEL_PATH.exists() and META_PATH.exists():
        return
    model, accuracy = train_model(bootstrap_dataset(), DEFAULT_VERSION)
    joblib.dump(model, MODEL_PATH)
    joblib.dump({"accuracy": accuracy, "model_version": DEFAULT_VERSION}, META_PATH)


def train_model(frame: pd.DataFrame, model_version: str) -> tuple[Pipeline, float]:
    X = frame[["temperature", "humidity"]]
    y = frame["sprinkler_on"]
    test_size = 0.3 if len(frame) >= 10 else 0.2
    X_train, X_test, y_train, y_test = train_test_split(
        X, y, test_size=test_size, random_state=42, stratify=y
    )
    model = Pipeline(
        steps=[
            ("scaler", StandardScaler()),
            ("classifier", LogisticRegression(random_state=42))
        ]
    )
    model.fit(X_train, y_train)
    predictions = model.predict(X_test)
    accuracy = accuracy_score(y_test, predictions)
    joblib.dump(model, MODEL_PATH)
    joblib.dump({"accuracy": accuracy, "model_version": model_version}, META_PATH)
    return model, float(accuracy)


def build_training_frame(readings: list[SensorReading]) -> pd.DataFrame:
    records = [
        {
            "temperature": reading.temperature,
            "humidity": reading.humidity,
            "sprinkler_on": int(reading.sprinkler_on)
        }
        for reading in readings
    ]
    frame = pd.DataFrame(records)
    if len(frame) < 8:
        frame = pd.concat([frame, bootstrap_dataset()], ignore_index=True)
    return frame.dropna()


def load_model() -> Pipeline:
    bootstrap_model()
    return joblib.load(MODEL_PATH)


def load_metadata() -> dict[str, float | str]:
    bootstrap_model()
    return joblib.load(META_PATH)
