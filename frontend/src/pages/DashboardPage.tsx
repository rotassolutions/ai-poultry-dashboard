import { useEffect, useMemo, useState } from "react";

import { setAuthToken } from "../api/client";
import {
  fetchHistory,
  fetchLatestData,
  login,
  predictSprinkler,
  retrainModel,
  sendManualControl
} from "../api/sprinklerApi";
import { ControlPanel } from "../components/ControlPanel";
import { MetricCard } from "../components/MetricCard";
import { NodeSidebar } from "../components/NodeSidebar";
import { StatusBadge } from "../components/StatusBadge";
import { TrendChart } from "../components/TrendChart";
import { simulationReadings } from "../data/simulationData";
import { usePolling } from "../hooks/usePolling";
import type { NodeSummary, PredictionResponse, Reading } from "../types";

const TOKEN_KEY = "sprinkler-admin-token";
const MODE_KEY = "sprinkler-dashboard-mode";

type DashboardMode = "simulation" | "hardware";

type SimulationState = {
  latestNodes: NodeSummary[];
  historyByNode: Record<string, Reading[]>;
};

function buildSimulationState(): SimulationState {
  const historyByNode = simulationReadings.reduce<Record<string, Reading[]>>((acc, reading) => {
    const list = acc[reading.node_id] ?? [];
    list.push(reading);
    acc[reading.node_id] = list;
    return acc;
  }, {});

  const latestNodes = Object.entries(historyByNode).map(([nodeId, items]) => {
    const latestReading = items[items.length - 1];
    const status = latestReading.temperature >= 35 || latestReading.humidity <= 50 ? "critical" : "safe";
    return {
      node_id: nodeId,
      latest_reading: latestReading,
      status
    } satisfies NodeSummary;
  });

  latestNodes.sort((a, b) => a.node_id.localeCompare(b.node_id));
  return { latestNodes, historyByNode };
}

const simulationState = buildSimulationState();

function buildSimulationPrediction(reading: Reading): PredictionResponse {
  const sprinklerOn = reading.temperature >= 34 || reading.humidity <= 55;
  return {
    sprinkler_on: sprinklerOn,
    confidence: sprinklerOn ? 0.91 : 0.84,
    model_version: "simulation-v1",
    reason: sprinklerOn
      ? "Simulation mode recommends sprinkler activity because temperature is rising or humidity is dropping."
      : "Simulation mode indicates the node is operating within a safer comfort range."
  };
}

export function DashboardPage() {
  const [mode, setMode] = useState<DashboardMode>(() => {
    const saved = localStorage.getItem(MODE_KEY);
    return saved === "hardware" ? "hardware" : "simulation";
  });
  const [nodes, setNodes] = useState<NodeSummary[]>([]);
  const [activeNodeId, setActiveNodeId] = useState<string | null>(null);
  const [history, setHistory] = useState<Reading[]>([]);
  const [prediction, setPrediction] = useState<PredictionResponse | null>(null);
  const [token, setToken] = useState<string | null>(() => localStorage.getItem(TOKEN_KEY));
  const [message, setMessage] = useState<string>("Preparing dashboard...");
  const [simulationOverrides, setSimulationOverrides] = useState<Record<string, boolean>>({});

  useEffect(() => {
    setAuthToken(token);
  }, [token]);

  useEffect(() => {
    localStorage.setItem(MODE_KEY, mode);
  }, [mode]);

  function loadSimulationDashboard() {
    const latest = simulationState.latestNodes.map((node) => {
      const override = simulationOverrides[node.node_id];
      if (override === undefined) {
        return node;
      }
      return {
        ...node,
        latest_reading: {
          ...node.latest_reading,
          sprinkler_on: override,
          relay1_on: override,
          relay2_on: override ? node.latest_reading.relay2_on : false
        }
      };
    });

    setNodes(latest);
    const selectedNode = activeNodeId ?? latest[0]?.node_id ?? null;
    setActiveNodeId(selectedNode);
    if (!selectedNode) {
      setHistory([]);
      setPrediction(null);
      setMessage("Simulation mode is ready, but no demo nodes are available.");
      return;
    }
    const selected = latest.find((node) => node.node_id === selectedNode) ?? latest[0];
    const baseHistory = simulationState.historyByNode[selected.node_id] ?? [];
    const override = simulationOverrides[selected.node_id];
    const adjustedHistory = override === undefined
      ? baseHistory
      : baseHistory.map((item, index) =>
          index === baseHistory.length - 1
            ? {
                ...item,
                sprinkler_on: override,
                relay1_on: override,
                relay2_on: override ? item.relay2_on : false
              }
            : item
        );

    setHistory(adjustedHistory);
    setPrediction(buildSimulationPrediction(selected.latest_reading));
    setMessage("Simulation mode uses built-in sample node data for demos and testing.");
  }

  async function loadHardwareDashboard() {
    try {
      const latest = await fetchLatestData();
      setNodes(latest);
      const selectedNode = activeNodeId ?? latest[0]?.node_id ?? null;
      setActiveNodeId(selectedNode);
      if (!selectedNode) {
        setHistory([]);
        setPrediction(null);
        setMessage("Hardware mode is active. Post readings from the ESP32 to begin monitoring.");
        return;
      }
      const selected = latest.find((node) => node.node_id === selectedNode) ?? latest[0];
      const historyResponse = await fetchHistory(selected.node_id, 36);
      const ai = await predictSprinkler(
        selected.latest_reading.temperature,
        selected.latest_reading.humidity
      );
      setHistory(historyResponse.items);
      setPrediction(ai);
      setMessage(`Hardware mode is streaming live backend data for ${selected.node_id.replace("N", "Node ")}.`);
    } catch {
      setNodes([]);
      setHistory([]);
      setPrediction(null);
      setMessage("Hardware mode could not reach the backend. Make sure the API is running and CORS includes your frontend URL.");
    }
  }

  async function loadDashboard() {
    if (mode === "simulation") {
      loadSimulationDashboard();
      return;
    }
    await loadHardwareDashboard();
  }

  usePolling(() => {
    if (mode === "hardware") {
      return loadHardwareDashboard();
    }
  }, 10000);

  useEffect(() => {
    void loadDashboard();
  }, [activeNodeId, mode, simulationOverrides]);

  const activeNode = useMemo(
    () => nodes.find((node) => node.node_id === activeNodeId) ?? null,
    [activeNodeId, nodes]
  );

  const temperatureAccent = activeNode && activeNode.latest_reading.temperature >= 35 ? "critical" : "safe";
  const humidityAccent = activeNode && activeNode.latest_reading.humidity <= 50 ? "critical" : "safe";

  async function handleLogin(username: string, password: string) {
    if (mode === "simulation") {
      setToken("simulation-token");
      setMessage("Simulation admin access enabled for demo control actions.");
      return;
    }
    const result = await login(username, password);
    localStorage.setItem(TOKEN_KEY, result.access_token);
    setToken(result.access_token);
    setMessage("Admin access enabled for manual sprinkler control.");
  }

  async function handleManualControl(sprinklerOn: boolean) {
    if (!activeNode) {
      return;
    }
    if (mode === "simulation") {
      setSimulationOverrides((current) => ({ ...current, [activeNode.node_id]: sprinklerOn }));
      setMessage(`Simulation override set ${sprinklerOn ? "ON" : "OFF"} for ${activeNode.node_id.replace("N", "Node ")}.`);
      return;
    }
    const result = await sendManualControl(activeNode.node_id, sprinklerOn);
    setMessage(`Manual command ${result.command} saved for ${activeNode.node_id.replace("N", "Node ")}.`);
    await loadHardwareDashboard();
  }

  async function handleRetrain() {
    if (mode === "simulation") {
      setMessage("Simulation mode uses a fixed demo model, so retraining is disabled.");
      return;
    }
    const result = await retrainModel();
    setMessage(
      `Model retrained on ${result.trained_samples} samples with ${(result.accuracy * 100).toFixed(1)}% accuracy.`
    );
    await loadHardwareDashboard();
  }

  return (
    <main className="dashboard-shell">
      <section className="hero">
        <div>
          <p className="eyebrow">Smart Sprinkler Management System for Poultry Heat Control</p>
          <h1>Low-latency climate monitoring and sprinkler control</h1>
          <p className="hero__copy">
            ESP32 + LoRa sensor network monitoring temperature, humidity, ammonia, and soil
            moisture with AI-assisted sprinkler decisions.
          </p>
          <div className="mode-switch" role="tablist" aria-label="Data source mode">
            <button
              type="button"
              className={mode === "simulation" ? "active" : ""}
              onClick={() => setMode("simulation")}
            >
              Simulation
            </button>
            <button
              type="button"
              className={mode === "hardware" ? "active" : ""}
              onClick={() => setMode("hardware")}
            >
              Hardware
            </button>
          </div>
        </div>
        <div className="hero__meta">
          <StatusBadge
            label={mode === "simulation" ? "Simulation Mode" : activeNode?.status === "critical" ? "Critical Environment" : "Safe Environment"}
            tone={mode === "simulation" ? "neutral" : activeNode?.status ?? "neutral"}
          />
          <p>{message}</p>
        </div>
      </section>

      <section className="dashboard-grid">
        <NodeSidebar
          nodes={nodes}
          activeNode={activeNodeId}
          onSelect={(nodeId) => setActiveNodeId(nodeId)}
        />

        <section className="content-grid">
          <div className="metric-grid">
            <MetricCard
              title="Temperature"
              value={`${activeNode?.latest_reading.temperature?.toFixed(1) ?? "--"} C`}
              helper="Bird comfort rises when shed temperature stays under 35 C."
              accent={temperatureAccent}
            />
            <MetricCard
              title="Humidity"
              value={`${activeNode?.latest_reading.humidity?.toFixed(0) ?? "--"} %`}
              helper="Balanced humidity helps reduce poultry heat stress."
              accent={humidityAccent}
            />
            <MetricCard
              title="Ammonia"
              value={`${activeNode?.latest_reading.ammonia?.toFixed(0) ?? "--"} ppm`}
              helper="Optional gas reading from each node."
              accent={(activeNode?.latest_reading.ammonia ?? 0) > 25 ? "critical" : "neutral"}
            />
            <MetricCard
              title="Soil Moisture"
              value={`${activeNode?.latest_reading.soil_moisture?.toFixed(0) ?? "--"} %`}
              helper="Useful when sprinklers are shared with nearby soil probes."
              accent="neutral"
            />
          </div>

          <div className="secondary-grid">
            <div className="panel summary-panel">
              <div className="panel__header">
                <h2>Node Status</h2>
                <span>{activeNode ? activeNode.node_id.replace("N", "Node ") : "No node"}</span>
              </div>
              <div className="summary-panel__body">
                <div>
                  <p>Sprinkler Status</p>
                  <strong className={activeNode?.latest_reading.sprinkler_on ? "text-critical" : "text-safe"}>
                    {activeNode?.latest_reading.sprinkler_on ? "ON" : "OFF"}
                  </strong>
                </div>
                <div>
                  <p>Relay 1</p>
                  <strong>{activeNode?.latest_reading.relay1_on ? "ON" : "OFF"}</strong>
                </div>
                <div>
                  <p>Relay 2</p>
                  <strong>{activeNode?.latest_reading.relay2_on ? "ON" : "OFF"}</strong>
                </div>
                <div>
                  <p>Model Version</p>
                  <strong>{prediction?.model_version ?? "--"}</strong>
                </div>
              </div>
              <p className="summary-panel__reason">{prediction?.reason ?? "Prediction will appear when a node is selected."}</p>
            </div>

            {activeNode && prediction ? (
              <ControlPanel
                activeNode={activeNode.node_id}
                aiDecision={prediction.sprinkler_on}
                sprinklerOn={activeNode.latest_reading.sprinkler_on}
                onLogin={handleLogin}
                onManualControl={handleManualControl}
                onRetrain={handleRetrain}
                isAuthenticated={Boolean(token)}
              />
            ) : null}
          </div>

          <TrendChart data={history} />
        </section>
      </section>
    </main>
  );
}
