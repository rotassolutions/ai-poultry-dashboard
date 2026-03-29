import { api } from "./client";
import type {
  ControlResponse,
  HistoryResponse,
  NodeSummary,
  PredictionResponse
} from "../types";

export async function fetchLatestData() {
  const { data } = await api.get<NodeSummary[]>("/data");
  return data;
}

export async function fetchHistory(nodeId: string, limit = 24) {
  const { data } = await api.get<HistoryResponse>("/history", {
    params: { node_id: nodeId, limit }
  });
  return data;
}

export async function predictSprinkler(temperature: number, humidity: number) {
  const { data } = await api.post<PredictionResponse>("/ml/predict", {
    temperature,
    humidity
  });
  return data;
}

export async function login(username: string, password: string) {
  const { data } = await api.post<{ access_token: string }>("/auth/login", {
    username,
    password
  });
  return data;
}

export async function sendManualControl(nodeId: string, sprinklerOn: boolean) {
  const { data } = await api.post<ControlResponse>("/control/manual", {
    node_id: nodeId,
    sprinkler_on: sprinklerOn
  });
  return data;
}

export async function retrainModel() {
  const { data } = await api.post("/ml/retrain");
  return data as { trained_samples: number; accuracy: number; model_version: string };
}
