import { useState } from "react";
import { api } from "./api";
import { Card, CardHeader, Button, Callout } from "@openuidev/react-ui";

export default function MotionCard({
  showLog,
}: {
  showLog: (text: string, variant: "danger" | "success") => void;
}) {
  const [jogBusy, setJogBusy] = useState(false);
  const [moveX, setMoveX] = useState(0);
  const [moveY, setMoveY] = useState(0);
  const [moveZ, setMoveZ] = useState(0);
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

  return (
    <Card>
      <CardHeader
        title="Перемещение осей"
        subtitle="Выберите координату и подтвердите движение"
      />
      <div style={{ marginBottom: 10 }}>
        <Button variant="primary" disabled={jogBusy} onClick={() => jog("G28")}>
          Home (G28)
        </Button>
      </div>
      {[
        { name: "X", value: moveX },
        { name: "Y", value: moveY },
        { name: "Z", value: moveZ },
      ].map((a, i) => (
        <div key={a.name} style={{ margin: "8px 0" }}>
          <div
            style={{
              display: "flex",
              justifyContent: "space-between",
              fontSize: 12,
              opacity: 0.8,
              marginBottom: 2,
            }}
          >
            <span>Ось {a.name}</span>
            <span>{a.value} мм</span>
          </div>
          <input
            type="range"
            min={0}
            max={180}
            value={a.value}
            onChange={(e) =>
              [setMoveX, setMoveY, setMoveZ][i](Number(e.target.value))
            }
          />
          <button
            disabled={jogBusy}
            onClick={() => jog("G90\nG1 " + a.name + a.value + " F600")}
          >
            Переместить {a.name}
          </button>
        </div>
      ))}

      <div
        style={{
          display: "flex",
          alignItems: "center",
          gap: 8,
          margin: "12px 0 6px",
        }}
      >
        <span style={{ width: 22, fontWeight: 600 }}>E</span>
        <Button
          variant="secondary"
          disabled={jogBusy}
          onClick={() => jog("G91\nG1 E-10 F600\nG90")}
        >
          −10 (ретракт)
        </Button>
        <Button
          variant="secondary"
          disabled={jogBusy}
          onClick={() => jog("G91\nG1 E10 F600\nG90")}
        >
          +10 (подача)
        </Button>
      </div>
      <Callout
        variant="warning"
        title="Внимание"
        description="Двигайте оси только когда принтер не печатает. Координаты — от Home (G28)."
      />
    </Card>
  );
}
