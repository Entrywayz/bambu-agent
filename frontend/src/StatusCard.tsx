import { Card, CardHeader, Tag } from "@openuidev/react-ui";

export default function StatusCard({
  status,
}: {
  status: Record<string, any> | null;
}) {
  const STATE_RU: Record<string, string> = {
    IDLE: "ожидание",
    PREPARE: "подготовка",
    RUNNING: "печать",
    PAUSE: "пауза",
    PAUSED: "пауза",
    FINISH: "завершено",
    FAILED: "ошибка",
  };
  const num = (v: any): number => (typeof v === "number" ? v : Number(v));
  const fmt = (v: any, fallback = "--") =>
    v === undefined || v === null || v === "" ? fallback : v;
  const state = status?.gcode_state || status?.print_status || "";
  const stateRu = STATE_RU[String(state).toUpperCase()] || state;
  const pct = num(status?.mc_percent);
  const pctOk = Number.isFinite(pct);
  const remaining = num(status?.mc_remaining_time);
  const layer = num(status?.layer_num);
  const total = num(status?.total_layer_num);
  const temps: Array<[string, number]> = [
    ["Сопло", num(status?.nozzle_temper)],
    ["Стол", num(status?.bed_temper)],
    ["Камера", num(status?.chamber_temper)],
  ];

  return (
    <Card>
      <CardHeader title="Статус принтера" />
      <div
        style={{
          display: "grid",
          gridTemplateColumns: "1fr 1fr 1fr",
          gap: 8,
          margin: "12px 0",
        }}
      >
        {temps.map(([label, v]) => (
          <div
            key={label}
            style={{
              background: "#1f232c",
              border: "1px solid #2a2f3a",
              borderRadius: 10,
              padding: 12,
            }}
          >
            <div style={{ fontSize: 12, opacity: 0.7 }}>{label}</div>
            <div style={{ fontSize: 22, fontWeight: 600 }}>
              {Number.isFinite(v) ? `${v.toFixed(0)}°C` : "--"}
            </div>
          </div>
        ))}
      </div>
      <div
        style={{
          display: "flex",
          gap: 8,
          alignItems: "center",
          flexWrap: "wrap",
        }}
      >
        <Tag
          variant={
            state === "RUNNING"
              ? "success"
              : state === "FAILED"
                ? "danger"
                : "info"
          }
          text={stateRu || "—"}
        />
        {pctOk && <Tag variant="neutral" text={`${pct}%`} />}
        {Number.isFinite(remaining) && remaining >= 0 && (
          <Tag variant="neutral" text={`осталось ${remaining} мин`} />
        )}
        {Number.isFinite(layer) && Number.isFinite(total) && (
          <Tag variant="neutral" text={`слой ${layer}/${total}`} />
        )}
      </div>
      {pctOk && (
        <div
          style={{
            height: 10,
            background: "#1f232c",
            borderRadius: 6,
            overflow: "hidden",
            marginTop: 12,
          }}
        >
          <div
            style={{
              height: "100%",
              width: `${Math.max(0, Math.min(100, pct))}%`,
              background: "#4f8cff",
              transition: "width .5s",
            }}
          />
        </div>
      )}
      <div style={{ fontSize: 12, opacity: 0.6, marginTop: 8 }}>
        Wi-Fi {fmt(status?.wifi_signal)} · файл:{" "}
        {fmt(status?.subtask_name, "—")}
      </div>
    </Card>
  );
}
