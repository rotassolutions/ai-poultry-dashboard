from pydantic import BaseModel, Field


class PredictRequest(BaseModel):
    temperature: float = Field(..., examples=[35.6])
    humidity: float = Field(..., examples=[56])


class PredictResponse(BaseModel):
    sprinkler_on: bool
    confidence: float
    model_version: str
    reason: str


class RetrainResponse(BaseModel):
    trained_samples: int
    accuracy: float
    model_version: str
