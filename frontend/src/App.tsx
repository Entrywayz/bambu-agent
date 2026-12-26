import Resources from "./Resources";
import ServicesCard from "./ServicesCard";
import Profiles, { useProfiles } from "./Profiles";
import FilamentCard, { trayColor, type Tray } from "./FilamentCard";
import CameraCard from "./CameraCard";
import StatusCard from "./StatusCard";
import Settings from "./Settings";
import GenerationCard from "./GenerationCard";
import MotionCard from "./MotionCard";
import Editor from "./Editor";
import { useState, useRef, useEffect, useCallback } from "react";
import { api } from "./api";
import {
  ThemeProvider,
  TextContent,
  Card,
  CardHeader,
  Button,
  Input,
  Callout,
  Tag,
} from "@openuidev/react-ui";
import "@openuidev/react-ui/styles/index.css";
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

type LogVariant = "info" | "success" | "danger";

export default function App() {
  const [status, setStatus] = useState<Status | null>(null);
  const [printer, setPrinter] = useState<{
    host?: string;
    device_id?: string;
    configured?: boolean;
  } | null>(null);
  const [availability, setAvailability] = useState<any>(null);
  const [filament, setFilament] = useState<{
    trays?: Tray[];
    current_tray?: any;
  } | null>(null);
  const [log, setLog] = useState("Готов.");
  const [logVariant, setLogVariant] = useState<LogVariant>("info");
  const [printName, setPrintName] = useState("");
  const [amsSlot, setAmsSlot] = useState<number | null>(null);
  const [bedType, setBedType] = useState("auto");
  const [timelapse, setTimelapse] = useState(false);
  const [speed, setSpeed] = useState("");
  const [busy, setBusy] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  const [resources, setResources] = useState(location.hash === "#resources");
  useEffect(() => {
    const update = () => setResources(location.hash === "#resources");
    window.addEventListener("hashchange", update);
    return () => window.removeEventListener("hashchange", update);
  }, []);
  const [showSetup, setShowSetup] = useState(false);

  const [mesh, setMesh] = useState<File | null>(null);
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
    } catch {
      setFilament(null);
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
    const body: Record<string, any> = {
      file,
      use_ams: amsSlot !== null,
      bed_type: bedType,
      timelapse,
    };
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
    if (missingSlot) {
      showLog("Проверьте выбранный слот AMS", "danger");
      return;
    }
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

  const doUpload = async (edited?: File) => {
    const f = edited || fileRef.current?.files?.[0];
    if (!f) {
      showLog("Выберите файл", "danger");
      return;
    }
    setBusy(true);
    try {
      const fd = new FormData();
      fd.append("file", f);
      if (edited && profiles.ready)
        fd.append("presets", JSON.stringify(profiles.values));
      if (amsSlot !== null) fd.append("ams_slot", String(amsSlot));
      showLog(`Загружаю ${f.name}…`);
      const up = await api<any>("/api/printer/upload", {
        method: "POST",
        body: fd,
      });
      setPrintName(up.remote);
      showLog(
        "На SD · " + up.remote + " · подтвердите печать по имени",
        "success",
      );
      return up.remote;
    } catch (e: any) {
      if (edited) throw e;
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

  const trays = filament?.trays;
  const tray = trays?.find(
    (t) => t.global_slot === amsSlot && t.filament_type !== "empty",
  );
  const profiles = useProfiles(tray);
  const missingSlot = amsSlot !== null && !tray;

  return (
    <ThemeProvider mode="dark">
      <div
        style={{
          minHeight: "100vh",
          background: "#0f1115",
          color: "#e6e8ee",
          padding: "clamp(12px, 2vw, 28px)",
          fontFamily:
            "system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif",
        }}
      >
        {showSetup && (
          <Settings
            close={() => {
              setShowSetup(false);
              refresh();
              refreshAvailability();
              refreshFilament();
            }}
          />
        )}
        <div style={{ maxWidth: 1480, margin: "0 auto" }}>
          <div
            style={{
              display: "flex",
              alignItems: "center",
              gap: 12,
              marginBottom: 20,
              flexWrap: "wrap",
            }}
          >
            <div>
              <h1 style={{ margin: 0, fontSize: 20 }}>Bambu Print</h1>
              <div style={{ fontSize: 13, opacity: 0.7 }}>
                {printer?.configured
                  ? `${printer.host} · ${printer.device_id}`
                  : "Настройте подключение к принтеру"}
              </div>
            </div>
            <div
              style={{
                marginLeft: "auto",
                display: "flex",
                gap: 8,
                alignItems: "center",
                flexWrap: "wrap",
              }}
            >
              <Button
                variant="secondary"
                onClick={() => {
                  location.hash = resources ? "editor" : "resources";
                }}
              >
                {resources ? "← Редактор" : "Ресурсы"}
              </Button>
              <Button variant="secondary" onClick={() => setShowSetup(true)}>
                Настройки
              </Button>
              <Tag
                variant={status ? "success" : "danger"}
                text={status ? "MQTT онлайн" : "нет данных"}
              />
            </div>
          </div>

          {resources && <Resources />}
          <div className="panel-view" hidden={resources}>
            <div className="studio setup-strip">
              <Profiles profiles={profiles} refreshAMS={refreshFilament} />
              <FilamentCard
                trays={trays}
                current={filament?.current_tray}
                amsSlot={amsSlot}
                setAmsSlot={setAmsSlot}
              />
              {missingSlot && (
                <p role="alert">
                  Выбранный слот недоступен. Проверьте AMS или выберите внешнюю
                  катушку.
                </p>
              )}
            </div>
            <Editor
              volume={profiles.machine?.volume}
              color={trayColor(tray)}
              canSlice={profiles.ready && !missingSlot}
              file={mesh}
              onFile={setMesh}
              busy={busy}
              onPrepare={(file) => doUpload(file)}
            />
            <div
              className="dashboard"
              style={{
                display: "grid",
                gridTemplateColumns:
                  "repeat(auto-fit, minmax(min(100%, 340px), 1fr))",
                gap: 16,
              }}
            >
              <ServicesCard availability={availability} />
              <StatusCard status={status} />
              {/* Печать */}
              <Card>
                <CardHeader title="Печать" />
                <div style={{ margin: "8px 0" }}>
                  <input
                    ref={fileRef}
                    type="file"
                    accept=".gcode,.3mf"
                    style={{ fontSize: 13, color: "#e6e8ee" }}
                  />
                  <div style={{ marginTop: 8 }}>
                    <Button
                      variant="primary"
                      disabled={busy}
                      onClick={() => doUpload()}
                    >
                      Подготовить на SD
                    </Button>
                  </div>
                </div>
                <div style={{ margin: "8px 0" }}>
                  <Input
                    value={printName}
                    onChange={(e) => setPrintName(e.target.value)}
                    placeholder="Файл на SD (CubeMini.3mf)"
                    size="medium"
                  />
                  <div style={{ marginTop: 8 }}>
                    <Button
                      variant="primary"
                      disabled={busy}
                      onClick={doPrintName}
                    >
                      Печать по имени
                    </Button>
                  </div>
                </div>

                <div
                  style={{
                    display: "grid",
                    gridTemplateColumns: "1fr 1fr",
                    gap: 10,
                    margin: "12px 0",
                  }}
                >
                  <div>
                    <label
                      style={{
                        fontSize: 12,
                        opacity: 0.7,
                        display: "block",
                        marginBottom: 4,
                      }}
                    >
                      Тип стола
                    </label>
                    <select
                      value={bedType}
                      onChange={(e) => setBedType(e.target.value)}
                      style={{
                        width: "100%",
                        padding: 8,
                        borderRadius: 8,
                        background: "#1f232c",
                        color: "#e6e8ee",
                        border: "1px solid #2a2f3a",
                      }}
                    >
                      {BED_TYPES.map(([v, l]) => (
                        <option key={v} value={v}>
                          {l}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label
                      style={{
                        fontSize: 12,
                        opacity: 0.7,
                        display: "block",
                        marginBottom: 4,
                      }}
                    >
                      Скорость
                    </label>
                    <select
                      value={speed}
                      onChange={(e) => doSpeed(e.target.value)}
                      style={{
                        width: "100%",
                        padding: 8,
                        borderRadius: 8,
                        background: "#1f232c",
                        color: "#e6e8ee",
                        border: "1px solid #2a2f3a",
                      }}
                    >
                      {SPEEDS.map(([v, l]) => (
                        <option key={v} value={v}>
                          {l}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
                <label
                  style={{
                    display: "flex",
                    alignItems: "center",
                    gap: 8,
                    fontSize: 13,
                    cursor: "pointer",
                  }}
                >
                  <input
                    type="checkbox"
                    checked={timelapse}
                    onChange={(e) => setTimelapse(e.target.checked)}
                  />
                  Записывать таймлапс
                </label>

                <Callout variant={logVariant} title="Лог" description={log} />
              </Card>
              {/* Управление */}
              <Card>
                <CardHeader title="Управление" />
                <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                  <Button
                    variant="secondary"
                    disabled={busy}
                    onClick={() => doAction("/api/printer/pause", "Пауза")}
                  >
                    Пауза
                  </Button>
                  <Button
                    variant="primary"
                    disabled={busy}
                    onClick={() =>
                      doAction("/api/printer/resume", "Возобновить")
                    }
                  >
                    Возобновить
                  </Button>
                  <Button
                    variant="primary"
                    buttonType="destructive"
                    disabled={busy}
                    onClick={() => doAction("/api/printer/stop", "Стоп")}
                  >
                    Стоп
                  </Button>
                </div>
                <div style={{ marginTop: 12 }}>
                  <TextContent variant="sunk">
                    <div style={{ fontSize: 13, lineHeight: 1.6 }}>
                      Слот AMS:{" "}
                      <strong>
                        {tray
                          ? tray.unit + 1 + "." + (tray.slot + 1)
                          : "внешняя катушка"}
                      </strong>
                      <br />
                      Тип стола:{" "}
                      <strong>
                        {BED_TYPES.find(([v]) => v === bedType)?.[1] || bedType}
                      </strong>
                      <br />
                      Таймлапс: <strong>{timelapse ? "да" : "нет"}</strong>
                    </div>
                  </TextContent>
                </div>
              </Card>
              <GenerationCard
                enabled={!!availability?.generation}
                draftAvailable={!!availability?.flito?.available}
                onMesh={(file) => {
                  setMesh(file);
                  window.scrollTo({ top: 0, behavior: "smooth" });
                }}
              />
              <CameraCard />
              <MotionCard showLog={showLog} />
            </div>
          </div>
        </div>
      </div>
    </ThemeProvider>
  );
}
