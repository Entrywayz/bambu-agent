import { useCallback, useEffect, useRef, useState } from "react";
import {
  ThemeProvider,
  Card,
  CardHeader,
  Button,
  Input,
  Callout,
  Tag,
  TextContent,
  MarkDownRenderer,
} from "@openuidev/react-ui";
import "@openuidev/react-ui/styles/index.css";

const STATE_RU: Record<string, string> = {
  IDLE: "ожидание",
  PREPARE: "подготовка",
  RUNNING: "печать",
  PAUSE: "пауза",
  PAUSED: "пауза",
  FINISH: "завершено",
  FAILED: "ошибка",
};

const BED_TYPES = [
  ["auto", "Авто"],
  ["textured_pei_plate", "Textured PEI"],
  ["cool_plate", "Cool Plate"],
  ["engineering_plate", "Engineering"],
];

const SPEEDS = [
  ["", "не менять"],
  ["silent", "Тихий (50%)"],
  ["standard", "Стандарт (100%)"],
  ["sport", "Спорт (125%)"],
  ["ludicrous", "Быстрый (166%)"],
];

type Status = Record<string, any>;
type Tray = {
  slot: number;
  filament_type: string;
  color_hex: string | null;
  color: string;
  remaining_percent: number | null;
  tray_sub_brands: string | null;
};

async function api<T = any>(path: string, opts: RequestInit = {}): Promise<T> {
  const res = await fetch(path, opts);
  if (!res.ok) {
    let detail = `${res.status} ${res.statusText}`;
    try {
      const body = await res.json();
      if (body.detail) {
        detail = typeof body.detail === "string" ? body.detail : JSON.stringify(body.detail);
      }
    } catch {}
    throw new Error(detail);
  }
  return res.json();
}

const num = (v: any): number => (typeof v === "number" ? v : Number(v));
const fmt = (v: any, fallback = "--") =>
  v === undefined || v === null || v === "" ? fallback : v;
const gb = (bytes: number) => (Number.isFinite(bytes) && bytes ? `${(bytes / 1e9).toFixed(1)} ГБ` : "");

type LogVariant = "info" | "success" | "danger";

function ChatMessage({ role, content }: { role: "user" | "assistant"; content: string }) {
  if (role === "user") {
    return (
      <div style={{ margin: "8px 0" }}>
        <TextContent variant="sunk">
          <strong>Вы:</strong> {content}
        </TextContent>
      </div>
    );
  }
  return (
    <div style={{ margin: "8px 0" }}>
      <MarkDownRenderer textMarkdown={content} />
    </div>
  );
}

export default function App() {
  const [status, setStatus] = useState<Status | null>(null);
  const [printer, setPrinter] = useState<{ host?: string; device_id?: string; configured?: boolean } | null>(null);
  const [device, setDevice] = useState<{ loaded?: boolean; gpu?: boolean; models?: any[] } | null>(null);
  const [availability, setAvailability] = useState<any>(null);
  const [filament, setFilament] = useState<{ trays?: Tray[]; current_tray?: any } | null>(null);
  const [log, setLog] = useState("Готов.");
  const [logVariant, setLogVariant] = useState<LogVariant>("info");
  const [printName, setPrintName] = useState("");
  const [amsSlot, setAmsSlot] = useState<number | null>(0);
  const [bedType, setBedType] = useState("auto");
  const [timelapse, setTimelapse] = useState(false);
  const [speed, setSpeed] = useState("");
  const [chat, setChat] = useState<{ role: "user" | "assistant"; content: string }[]>([]);
  const [chatInput, setChatInput] = useState("");
  const [busy, setBusy] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  // FLiTo
  const [flitoBusy, setFlitoBusy] = useState(false);
  const [flitoResult, setFlitoResult] = useState<Record<string, any> | null>(null);
  const [flitoError, setFlitoError] = useState<string>("");
  const flitoFileRef = useRef<HTMLInputElement>(null);

  // Перемещение осей
  const [jogBusy, setJogBusy] = useState(false);
  const [moveX, setMoveX] = useState(0);
  const [moveY, setMoveY] = useState(0);
  const [moveZ, setMoveZ] = useState(0);
  const lastAxisMove = useRef(0);
  const axisTimer = useRef<any>(null);

  // Настройки / онбординг
  const [settings, setSettings] = useState<any>(null);
  const [showSetup, setShowSetup] = useState(false);
  const [setupForm, setSetupForm] = useState({ host: "", access_code: "", device_id: "", ollama_base_url: "", ollama_model: "", flito_url: "" });
  const [saving, setSaving] = useState(false);
  const [setupError, setSetupError] = useState("");

  const refresh = useCallback(async () => {
    try {
      setStatus(await api<Status>("/api/printer/status"));
    } catch {
      setStatus(null);
    }
    try {
      setPrinter(await api("/api/printer"));
    } catch {}
  }, []);

  const refreshFilament = useCallback(async () => {
    try {
      setFilament(await api("/api/printer/filament"));
    } catch {}
  }, []);

  const refreshDevice = useCallback(async () => {
    try {
      setDevice(await api("/api/ollama/ps"));
    } catch {
      setDevice(null);
    }
  }, []);

  const refreshAvailability = useCallback(async () => {
    try {
      setAvailability(await api("/api/availability"));
    } catch {
      setAvailability(null);
    }
  }, []);

  useEffect(() => {
    refresh();
    const t = setInterval(refresh, 4000);
    return () => clearInterval(t);
  }, [refresh]);

  useEffect(() => {
    refreshFilament();
    const t = setInterval(refreshFilament, 30000);
    return () => clearInterval(t);
  }, [refreshFilament]);

  useEffect(() => {
    refreshDevice();
    const t = setInterval(refreshDevice, 30000);
    return () => clearInterval(t);
  }, [refreshDevice]);

  useEffect(() => {
    refreshAvailability();
    const t = setInterval(refreshAvailability, 15000);
    return () => clearInterval(t);
  }, [refreshAvailability]);

  const showLog = (text: string, variant: LogVariant = "info") => {
    setLog(text);
    setLogVariant(variant);
  };

  const doAction = async (path: string, label: string) => {
    setBusy(true);
    try {
      const r = await api(path, { method: "POST" });
      showLog(`${label}: ${JSON.stringify(r)}`, "success");
      refresh();
    } catch (e: any) {
      showLog(`Ошибка: ${e.message}`, "danger");
    } finally {
      setBusy(false);
    }
  };

  const doPrint = async (file: string) => {
    const body: Record<string, any> = { file, use_ams: true, bed_type: bedType, timelapse };
    if (amsSlot != null) body.ams_mapping = [amsSlot];
    const r = await api("/api/printer/print", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    showLog(`Печать запущена: ${JSON.stringify(r)}`, "success");
    refresh();
  };

  const doPrintName = async () => {
    if (!printName.trim()) {
      showLog("Введите имя файла", "danger");
      return;
    }
    setBusy(true);
    try {
      await doPrint(printName.trim());
    } catch (e: any) {
      showLog(`Ошибка: ${e.message}`, "danger");
    } finally {
      setBusy(false);
    }
  };

  const doUpload = async () => {
    const f = fileRef.current?.files?.[0];
    if (!f) {
      showLog("Выберите файл", "danger");
      return;
    }
    setBusy(true);
    try {
      const fd = new FormData();
      fd.append("file", f);
      showLog(`Загружаю ${f.name}…`);
      const up = await api<any>("/api/printer/upload", { method: "POST", body: fd });
      await doPrint(up.remote || f.name);
    } catch (e: any) {
      showLog(`Ошибка: ${e.message}`, "danger");
    } finally {
      setBusy(false);
    }
  };

  const doSpeed = async (profile: string) => {
    setSpeed(profile);
    if (!profile) return;
    setBusy(true);
    try {
      const r = await api("/api/printer/speed", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ profile }),
      });
      showLog(`Скорость: ${JSON.stringify(r)}`, "success");
    } catch (e: any) {
      showLog(`Ошибка: ${e.message}`, "danger");
    } finally {
      setBusy(false);
    }
  };

  const sendChat = async () => {
    const text = chatInput.trim();
    if (!text || busy) return;
    setChatInput("");
    setChat((c) => [...c, { role: "user", content: text }]);
    setBusy(true);
    try {
      const r = await api<{ reply: string }>("/api/agent/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ message: text }),
      });
      setChat((c) => [...c, { role: "assistant", content: r.reply || "(пусто)" }]);
      refreshDevice();
    } catch (e: any) {
      setChat((c) => [...c, { role: "assistant", content: "Ошибка: " + e.message }]);
    } finally {
      setBusy(false);
    }
  };

  const doFlito = async () => {
    const f = flitoFileRef.current?.files?.[0];
    if (!f) {
      setFlitoError("Выберите изображение");
      return;
    }
    setFlitoBusy(true);
    setFlitoError("");
    setFlitoResult(null);
    try {
      const fd = new FormData();
      fd.append("file", f);
      const r = await api<any>("/api/flito/generate", { method: "POST", body: fd });
      setFlitoResult(r);
      // автоскачивание результата (.ply)
      if (r?.ply_url_abs) {
        const a = document.createElement("a");
        a.href = `/api/flito/download?url=${encodeURIComponent(r.ply_url_abs)}`;
        a.download = "";
        document.body.appendChild(a);
        a.click();
        a.remove();
      }
    } catch (e: any) {
      setFlitoError(e.message);
    } finally {
      setFlitoBusy(false);
    }
  };

  const loadSettings = useCallback(async () => {
    try {
      const s = await api("/api/settings");
      setSettings(s);
      setSetupForm({
        host: s.printer?.host || "",
        access_code: s.printer?.access_code || "",
        device_id: s.printer?.device_id || "",
        ollama_base_url: s.ollama_base_url || "",
        ollama_model: s.ollama_model || "",
        flito_url: s.flito_url || "",
      });
      if (!s.configured) setShowSetup(true);
    } catch {}
  }, []);

  useEffect(() => {
    loadSettings();
  }, [loadSettings]);

  const saveSettings = async () => {
    setSaving(true);
    setSetupError("");
    try {
      const s = await api("/api/settings", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          printer: { host: setupForm.host, access_code: setupForm.access_code, device_id: setupForm.device_id },
          ollama_base_url: setupForm.ollama_base_url,
          ollama_model: setupForm.ollama_model,
          flito_url: setupForm.flito_url,
        }),
      });
      setSettings(s);
      setShowSetup(false);
      refresh();
      refreshFilament();
    } catch (e: any) {
      setSetupError(e.message);
    } finally {
      setSaving(false);
    }
  };

  const sendGcode = async (gcode: string): Promise<any> => {
    return api("/api/printer/gcode", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ gcode }),
    });
  };

  const jog = async (gcode: string) => {
    setJogBusy(true);
    try {
      const r = await sendGcode(gcode);
      showLog(`G-code: ${JSON.stringify(r)}`, "success");
    } catch (e: any) {
      showLog(`Ошибка: ${e.message}`, "danger");
    } finally {
      setJogBusy(false);
    }
  };

  // Живое перемещение при перетаскивании ползунка (троттлинг ~250 мс)
  const axisMove = (x: number, y: number, z: number) => {
    const gcode = `G1 X${x} Y${y} Z${z} F6000`;
    const now = Date.now();
    const since = now - lastAxisMove.current;
    if (since >= 250) {
      lastAxisMove.current = now;
      sendGcode(gcode).catch(() => {});
    } else {
      if (axisTimer.current) clearTimeout(axisTimer.current);
      axisTimer.current = setTimeout(() => {
        lastAxisMove.current = Date.now();
        sendGcode(gcode).catch(() => {});
      }, 250 - since);
    }
  };

  const onAxis = (axis: "X" | "Y" | "Z", val: number) => {
    const nx = axis === "X" ? val : moveX;
    const ny = axis === "Y" ? val : moveY;
    const nz = axis === "Z" ? val : moveZ;
    setMoveX(nx);
    setMoveY(ny);
    setMoveZ(nz);
    axisMove(nx, ny, nz);
  };

  const state = status?.gcode_state || status?.print_status || "";
  const stateRu = STATE_RU[String(state).toUpperCase()] || state;
  const pct = num(status?.mc_percent);
  const pctOk = Number.isFinite(pct);
  const remaining = num(status?.mc_remaining_time);
  const layer = num(status?.layer_num);
  const total = num(status?.total_layer_num);
  const trays = filament?.trays;

  const llmGpu = device?.gpu;
  const llmLoaded = device?.loaded;
  const llmModel = device?.models?.[0];

  const temps: Array<[string, number]> = [
    ["Сопло", num(status?.nozzle_temper)],
    ["Стол", num(status?.bed_temper)],
    ["Камера", num(status?.chamber_temper)],
  ];

  return (
    <ThemeProvider mode="dark">
      <div
        style={{
          minHeight: "100vh",
          background: "#0f1115",
          color: "#e6e8ee",
          padding: 24,
          fontFamily: "system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif",
        }}
      >
        {showSetup && (
          <div style={{ position: "fixed", inset: 0, background: "rgba(5,7,10,0.82)", zIndex: 50, display: "flex", alignItems: "center", justifyContent: "center", padding: 20 }}>
            <div style={{ background: "#181b22", border: "1px solid #2a2f3a", borderRadius: 14, padding: 24, maxWidth: 480, width: "100%", maxHeight: "92vh", overflowY: "auto" }}>
              <h2 style={{ margin: "0 0 4px", fontSize: 18 }}>Первичная настройка</h2>
              <div style={{ fontSize: 13, opacity: 0.7, marginBottom: 16 }}>
                Укажите принтер и сервисы. Сохраняется в <code>~/.bambu-agent/config.json</code> и <code>~/.bambu-mcp/credentials.json</code>.
              </div>

              <div style={{ margin: "10px 0" }}>
                <label style={{ fontSize: 12, opacity: 0.7, display: "block", marginBottom: 4 }}>IP принтера</label>
                <Input value={setupForm.host} onChange={(e) => setSetupForm({ ...setupForm, host: e.target.value })} placeholder="192.168.1.100" size="medium" />
              </div>
              <div style={{ margin: "10px 0" }}>
                <label style={{ fontSize: 12, opacity: 0.7, display: "block", marginBottom: 4 }}>Код доступа (Access Code)</label>
                <Input value={setupForm.access_code} onChange={(e) => setSetupForm({ ...setupForm, access_code: e.target.value })} placeholder="8-значный код с экрана принтера" size="medium" />
              </div>
              <div style={{ margin: "10px 0" }}>
                <label style={{ fontSize: 12, opacity: 0.7, display: "block", marginBottom: 4 }}>Серийный номер (Device ID)</label>
                <Input value={setupForm.device_id} onChange={(e) => setSetupForm({ ...setupForm, device_id: e.target.value })} placeholder="настройки принтера → серийный номер" size="medium" />
              </div>
              <div style={{ margin: "10px 0" }}>
                <label style={{ fontSize: 12, opacity: 0.7, display: "block", marginBottom: 4 }}>Ollama URL</label>
                <Input value={setupForm.ollama_base_url} onChange={(e) => setSetupForm({ ...setupForm, ollama_base_url: e.target.value })} placeholder="http://localhost:11434" size="medium" />
              </div>
              <div style={{ margin: "10px 0" }}>
                <label style={{ fontSize: 12, opacity: 0.7, display: "block", marginBottom: 4 }}>Ollama модель</label>
                <Input value={setupForm.ollama_model} onChange={(e) => setSetupForm({ ...setupForm, ollama_model: e.target.value })} placeholder="qwen3.5:9b" size="medium" />
              </div>
              <div style={{ margin: "10px 0" }}>
                <label style={{ fontSize: 12, opacity: 0.7, display: "block", marginBottom: 4 }}>FLiTo URL (опционально)</label>
                <Input value={setupForm.flito_url} onChange={(e) => setSetupForm({ ...setupForm, flito_url: e.target.value })} placeholder="http://127.0.0.1:8001" size="medium" />
              </div>

              {setupError && <Callout variant="danger" title="Ошибка" description={setupError} />}

              <div style={{ display: "flex", gap: 8, marginTop: 16 }}>
                <Button variant="primary" disabled={saving} onClick={saveSettings}>
                  {saving ? "Сохранение…" : "Сохранить и войти"}
                </Button>
                {settings?.configured && (
                  <Button variant="secondary" disabled={saving} onClick={() => setShowSetup(false)}>
                    Отмена
                  </Button>
                )}
              </div>
            </div>
          </div>
        )}
        <div style={{ maxWidth: 1280, margin: "0 auto" }}>
          <div style={{ display: "flex", alignItems: "center", gap: 12, marginBottom: 20, flexWrap: "wrap" }}>
            <div>
              <h1 style={{ margin: 0, fontSize: 20 }}>Bambu Print</h1>
              <div style={{ fontSize: 13, opacity: 0.7 }}>
                {printer?.configured ? `${printer.host} · ${printer.device_id}` : "подключение…"}
              </div>
            </div>
            <div style={{ marginLeft: "auto", display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
              <Button variant="secondary" onClick={() => setShowSetup(true)}>⚙ Настройки</Button>
              <Tag
                variant={llmGpu ? "success" : llmLoaded ? "warning" : "neutral"}
                text={
                  llmGpu
                    ? `LLM: GPU${llmModel ? " · " + gb(llmModel.size_vram) : ""}`
                    : llmLoaded
                      ? "LLM: CPU"
                      : "LLM: …"
                }
              />
              <Tag variant={status ? "success" : "danger"} text={status ? "MQTT онлайн" : "нет данных"} />
            </div>
          </div>

          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(340px, 1fr))", gap: 16 }}>
            {/* Доступность */}
            <Card>
              <CardHeader title="Доступность" subtitle="модели и сервисы" />
              <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
                <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                  <Tag variant={availability?.ollama?.ok ? "success" : "danger"} text="Ollama" />
                  <span style={{ fontSize: 13, opacity: 0.85 }}>{availability?.ollama?.model || "—"}</span>
                  {availability?.ollama?.loaded?.loaded && (
                    <Tag variant={availability.ollama.loaded.gpu ? "success" : "warning"} text={availability.ollama.loaded.gpu ? "GPU" : "CPU"} />
                  )}
                </div>
                <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                  <Tag variant={availability?.flito?.available ? "success" : "neutral"} text="FLiTo" />
                  <span style={{ fontSize: 13, opacity: 0.85 }}>
                    {availability?.flito?.available ? availability.flito.url : "не настроен"}
                  </span>
                </div>
                <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                  <Tag variant={availability?.printer?.mcp_connected ? "success" : "danger"} text="MCP · принтер" />
                  <span style={{ fontSize: 13, opacity: 0.85 }}>
                    {availability?.printer?.mcp_connected ? `подключён · ${availability.printer.host}` : "нет связи"}
                  </span>
                </div>
                {availability?.ollama?.installed?.length > 0 && (
                  <div style={{ fontSize: 12, opacity: 0.6 }}>
                    Модели: {availability.ollama.installed.join(", ")}
                  </div>
                )}
              </div>
            </Card>

            {/* Статус */}
            <Card>
              <CardHeader title="Статус принтера" />
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: 8, margin: "12px 0" }}>
                {temps.map(([label, v]) => (
                  <div key={label} style={{ background: "#1f232c", border: "1px solid #2a2f3a", borderRadius: 10, padding: 12 }}>
                    <div style={{ fontSize: 12, opacity: 0.7 }}>{label}</div>
                    <div style={{ fontSize: 22, fontWeight: 600 }}>
                      {Number.isFinite(v) ? `${v.toFixed(0)}°C` : "--"}
                    </div>
                  </div>
                ))}
              </div>
              <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
                <Tag variant={state === "RUNNING" ? "success" : state === "FAILED" ? "danger" : "info"} text={stateRu || "—"} />
                {pctOk && <Tag variant="neutral" text={`${pct}%`} />}
                {Number.isFinite(remaining) && remaining >= 0 && <Tag variant="neutral" text={`осталось ${remaining} мин`} />}
                {Number.isFinite(layer) && Number.isFinite(total) && <Tag variant="neutral" text={`слой ${layer}/${total}`} />}
              </div>
              {pctOk && (
                <div style={{ height: 10, background: "#1f232c", borderRadius: 6, overflow: "hidden", marginTop: 12 }}>
                  <div style={{ height: "100%", width: `${Math.max(0, Math.min(100, pct))}%`, background: "#4f8cff", transition: "width .5s" }} />
                </div>
              )}
              <div style={{ fontSize: 12, opacity: 0.6, marginTop: 8 }}>
                Wi-Fi {fmt(status?.wifi_signal)} · файл: {fmt(status?.subtask_name, "—")}
              </div>
            </Card>

            {/* Филамент / выбор цвета */}
            <Card>
              <CardHeader title="Филамент — выбор слота (цвет)" />
              {trays?.length ? (
                <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                  {trays.map((t, i) => {
                    const selected = amsSlot === i;
                    const color = (t.color_hex || "").slice(0, 6);
                    return (
                      <Button
                        key={i}
                        variant={selected ? "primary" : "secondary"}
                        onClick={() => setAmsSlot(i)}
                        style={{ display: "flex", alignItems: "center", gap: 10, justifyContent: "flex-start", width: "100%" }}
                      >
                        <span style={{ width: 16, height: 16, borderRadius: 4, background: `#${color || "888888"}`, display: "inline-block", flexShrink: 0 }} />
                        <span>Слот {i + 1}</span>
                        <span style={{ opacity: 0.85 }}>{t.filament_type || t.tray_sub_brands || "—"}</span>
                        <span style={{ marginLeft: "auto", opacity: 0.6, fontSize: 12 }}>
                          {t.remaining_percent != null ? `${t.remaining_percent}%` : ""} {selected ? "✓" : ""}
                        </span>
                      </Button>
                    );
                  })}
                </div>
              ) : (
                <TextContent variant="sunk">AMS: нет данных</TextContent>
              )}
            </Card>

            {/* Печать */}
            <Card>
              <CardHeader title="Печать" />
              <div style={{ margin: "8px 0" }}>
                <input ref={fileRef} type="file" accept=".gcode,.3mf,.stl" style={{ fontSize: 13, color: "#e6e8ee" }} />
                <div style={{ marginTop: 8 }}>
                  <Button variant="primary" disabled={busy} onClick={doUpload}>
                    Загрузить и печатать
                  </Button>
                </div>
              </div>
              <div style={{ margin: "8px 0" }}>
                <Input value={printName} onChange={(e) => setPrintName(e.target.value)} placeholder="Файл на SD (CubeMini.3mf)" size="medium" />
                <div style={{ marginTop: 8 }}>
                  <Button variant="primary" disabled={busy} onClick={doPrintName}>
                    Печать по имени
                  </Button>
                </div>
              </div>

              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10, margin: "12px 0" }}>
                <div>
                  <label style={{ fontSize: 12, opacity: 0.7, display: "block", marginBottom: 4 }}>Тип стола</label>
                  <select
                    value={bedType}
                    onChange={(e) => setBedType(e.target.value)}
                    style={{ width: "100%", padding: 8, borderRadius: 8, background: "#1f232c", color: "#e6e8ee", border: "1px solid #2a2f3a" }}
                  >
                    {BED_TYPES.map(([v, l]) => (
                      <option key={v} value={v}>{l}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label style={{ fontSize: 12, opacity: 0.7, display: "block", marginBottom: 4 }}>Скорость</label>
                  <select
                    value={speed}
                    onChange={(e) => doSpeed(e.target.value)}
                    style={{ width: "100%", padding: 8, borderRadius: 8, background: "#1f232c", color: "#e6e8ee", border: "1px solid #2a2f3a" }}
                  >
                    {SPEEDS.map(([v, l]) => (
                      <option key={v} value={v}>{l}</option>
                    ))}
                  </select>
                </div>
              </div>
              <label style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 13, cursor: "pointer" }}>
                <input type="checkbox" checked={timelapse} onChange={(e) => setTimelapse(e.target.checked)} />
                Записывать таймлапс
              </label>

              <Callout variant={logVariant} title="Лог" description={log} />
            </Card>

            {/* Управление */}
            <Card>
              <CardHeader title="Управление" />
              <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                <Button variant="secondary" disabled={busy} onClick={() => doAction("/api/printer/pause", "Пауза")}>
                  ⏸ Пауза
                </Button>
                <Button variant="primary" disabled={busy} onClick={() => doAction("/api/printer/resume", "Возобновить")}>
                  ▶ Возобновить
                </Button>
                <Button variant="primary" buttonType="destructive" disabled={busy} onClick={() => doAction("/api/printer/stop", "Стоп")}>
                  ⏹ Стоп
                </Button>
              </div>
              <div style={{ marginTop: 12 }}>
                <TextContent variant="sunk">
                  <div style={{ fontSize: 13, lineHeight: 1.6 }}>
                    Слот AMS: <strong>{amsSlot != null ? amsSlot + 1 : "авто"}</strong>
                    <br />
                    Тип стола: <strong>{BED_TYPES.find(([v]) => v === bedType)?.[1] || bedType}</strong>
                    <br />
                    Таймлапс: <strong>{timelapse ? "да" : "нет"}</strong>
                  </div>
                </TextContent>
              </div>
            </Card>

            {/* FLiTo: image -> 3D */}
            <Card>
              <CardHeader title="FLiTo — 3D из изображения" subtitle="требует запущенный FLiTo-сервис (FLITO_URL)" />
              <div style={{ margin: "8px 0" }}>
                <input ref={flitoFileRef} type="file" accept="image/*" style={{ fontSize: 13, color: "#e6e8ee" }} />
                <div style={{ marginTop: 8 }}>
                  <Button variant="primary" disabled={flitoBusy} onClick={doFlito}>
                    {flitoBusy ? "Генерация…" : "Генерировать 3D"}
                  </Button>
                </div>
              </div>
              {flitoError && <Callout variant="danger" title="FLiTo" description={flitoError} />}
              {flitoResult && (
                <div style={{ marginTop: 10 }}>
                  <TextContent variant="sunk">
                    <div style={{ fontSize: 13, lineHeight: 1.7 }}>
                      Готово · result_id: <strong>{flitoResult.result_id}</strong>
                      {flitoResult.ply_url_abs && (
                        <div><a href={flitoResult.ply_url_abs} target="_blank" rel="noreferrer" style={{ color: "#4f8cff" }}>Скачать .ply</a></div>
                      )}
                      {flitoResult.spz_url_abs && (
                        <div><a href={flitoResult.spz_url_abs} target="_blank" rel="noreferrer" style={{ color: "#4f8cff" }}>Скачать .spz</a></div>
                      )}
                    </div>
                  </TextContent>
                </div>
              )}
            </Card>

            {/* Камера */}
            <Card>
              <CardHeader title="Камера принтера" subtitle="живой поток (MJPEG)" />
              <div style={{ marginBottom: 8 }}>
                <a href="/api/printer/camera" download style={{ textDecoration: "none" }}>
                  <Button variant="secondary">📷 Скачать фото</Button>
                </a>
              </div>
              <img
                src="/api/printer/camera/stream"
                alt="Поток с камеры"
                style={{ width: "100%", borderRadius: 8, border: "1px solid #2a2f3a", background: "#0b0d11", minHeight: 240, objectFit: "contain" }}
                onError={(e) => { (e.target as HTMLImageElement).style.opacity = "0.25"; }}
              />
            </Card>

            {/* Перемещение осей */}
            <Card>
              <CardHeader title="Перемещение осей" subtitle="ползунки двигают оси сразу (мм)" />
              <div style={{ marginBottom: 10 }}>
                <Button variant="primary" disabled={jogBusy} onClick={() => jog("G28")}>🏠 Home (G28)</Button>
              </div>
              {[
                { name: "X", value: moveX },
                { name: "Y", value: moveY },
                { name: "Z", value: moveZ },
              ].map((a) => (
                <div key={a.name} style={{ margin: "8px 0" }}>
                  <div style={{ display: "flex", justifyContent: "space-between", fontSize: 12, opacity: 0.8, marginBottom: 2 }}>
                    <span>Ось {a.name}</span>
                    <span>{a.value} мм</span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={180}
                    step={1}
                    value={a.value}
                    onChange={(e) => onAxis(a.name as "X" | "Y" | "Z", Number(e.target.value))}
                    style={{ width: "100%", accentColor: "#4f8cff" }}
                  />
                </div>
              ))}

              <div style={{ display: "flex", alignItems: "center", gap: 8, margin: "12px 0 6px" }}>
                <span style={{ width: 22, fontWeight: 600 }}>E</span>
                <Button variant="secondary" disabled={jogBusy} onClick={() => jog("G91\nG1 E-10 F600\nG90")}>−10 (ретракт)</Button>
                <Button variant="secondary" disabled={jogBusy} onClick={() => jog("G91\nG1 E10 F600\nG90")}>+10 (подача)</Button>
              </div>
              <Callout variant="warning" title="Внимание" description="Двигайте оси только когда принтер не печатает. Координаты — от Home (G28)." />
            </Card>

            {/* Ассистент */}
            <Card>
              <CardHeader
                title="Ассистент (qwen3.5:9b)"
                subtitle={llmGpu ? `работает на GPU · ${gb(llmModel?.size_vram)} VRAM` : "устройство определяется…"}
              />
              <div style={{ minHeight: 200, maxHeight: 360, overflowY: "auto", padding: "8px 0" }}>
                {chat.length === 0 && (
                  <TextContent variant="sunk">Спросите о статусе принтера или управлении печатью.</TextContent>
                )}
                {chat.map((m, i) => (
                  <ChatMessage key={i} role={m.role} content={m.content} />
                ))}
                {busy && <div style={{ fontSize: 13, opacity: 0.6 }}>думаю…</div>}
              </div>
              <div style={{ display: "flex", gap: 8, marginTop: 8 }}>
                <Input
                  value={chatInput}
                  onChange={(e) => setChatInput(e.target.value)}
                  onKeyDown={(e) => e.key === "Enter" && sendChat()}
                  placeholder="Например: какая температура сопла?"
                  size="medium"
                />
                <Button variant="primary" disabled={busy} onClick={sendChat}>
                  Спросить
                </Button>
              </div>
            </Card>
          </div>
        </div>
      </div>
    </ThemeProvider>
  );
}
