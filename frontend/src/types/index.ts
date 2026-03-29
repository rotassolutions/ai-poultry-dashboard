export type Reading = {
  id: number;
  node_id: string;
  temperature: number;
  humidity: number;
  ammonia?: number | null;
  soil_moisture?: number | null;
  relay1_on: boolean;
  relay2_on: boolean;
  sprinkler_on: boolean;
  ai_decision: boolean;
  created_at: string;
};

export type NodeSummary = {
  node_id: string;
  latest_reading: Reading;
  status: "safe" | "critical";
};

export type HistoryResponse = {
  node_id?: string | null;
  count: number;
  items: Reading[];
};

export type PredictionResponse = {
  sprinkler_on: boolean;
  confidence: number;
  model_version: string;
  reason: string;
};

export type ControlResponse = {
  id: number;
  node_id: string;
  mode: string;
  command: string;
  applied: boolean;
  notes?: string | null;
  created_at: string;
};
