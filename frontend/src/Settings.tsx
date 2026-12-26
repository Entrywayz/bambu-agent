import { useState, useEffect, useCallback } from "react";
import { api } from "./api";
import { Button, Input, Callout } from "@openuidev/react-ui";
export default function Settings({ close }: { close: () => void }) {
  const [setupForm, setSetupForm] = useState({
    host: "",
    access_code: "",
    device_id: "",
    flito_url: "",
  });
  const [saving, setSaving] = useState(false);
  const [setupError, setSetupError] = useState("");
  const loadSettings = useCallback(async () => {
    try {
      const s = await api("/api/settings");

      setSetupForm({
        host: s.printer?.host || "",
        access_code: s.printer?.access_code || "",
        device_id: s.printer?.device_id || "",
        flito_url: s.flito_url || "",
      });
    } catch {}
  }, []);

  useEffect(() => {
    loadSettings();
  }, [loadSettings]);

  const saveSettings = async () => {
    setSaving(true);
    setSetupError("");
    try {
      await api("/api/settings", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          printer: {
            host: setupForm.host,
            access_code: setupForm.access_code,
            device_id: setupForm.device_id,
          },
          flito_url: setupForm.flito_url,
        }),
      });

      close();
    } catch (e: any) {
      setSetupError(e.message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="settings-sheet"
      style={{
        position: "fixed",
        inset: 0,
        background: "rgba(5,7,10,0.62)",
        backdropFilter: "blur(14px)",
        zIndex: 50,
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        padding: 20,
      }}
    >
      <div
        style={{
          background: "#181b22",
          border: "1px solid #2a2f3a",
          borderRadius: 14,
          padding: 24,
          maxWidth: 480,
          width: "100%",
          maxHeight: "92vh",
          overflowY: "auto",
        }}
      >
        <h2 style={{ margin: "0 0 4px", fontSize: 18 }}>Настройки</h2>
        <div style={{ fontSize: 13, opacity: 0.7, marginBottom: 16 }}>
          Настройки сохраняются в data/config.json.{" "}
        </div>

        <div style={{ margin: "10px 0" }}>
          <label
            style={{
              fontSize: 12,
              opacity: 0.7,
              display: "block",
              marginBottom: 4,
            }}
          >
            IP принтера
          </label>
          <Input
            value={setupForm.host}
            onChange={(e) =>
              setSetupForm({ ...setupForm, host: e.target.value })
            }
            placeholder="192.168.1.100"
            size="medium"
          />
        </div>
        <div style={{ margin: "10px 0" }}>
          <label
            style={{
              fontSize: 12,
              opacity: 0.7,
              display: "block",
              marginBottom: 4,
            }}
          >
            Код доступа (Access Code)
          </label>
          <Input
            type="password"
            value={setupForm.access_code}
            onChange={(e) =>
              setSetupForm({ ...setupForm, access_code: e.target.value })
            }
            placeholder="8-значный код с экрана принтера"
            size="medium"
          />
        </div>
        <div style={{ margin: "10px 0" }}>
          <label
            style={{
              fontSize: 12,
              opacity: 0.7,
              display: "block",
              marginBottom: 4,
            }}
          >
            Серийный номер (Device ID)
          </label>
          <Input
            value={setupForm.device_id}
            onChange={(e) =>
              setSetupForm({ ...setupForm, device_id: e.target.value })
            }
            placeholder="настройки принтера → серийный номер"
            size="medium"
          />
        </div>
        <div style={{ margin: "10px 0" }}>
          <label
            style={{
              fontSize: 12,
              opacity: 0.7,
              display: "block",
              marginBottom: 4,
            }}
          >
            FLiTo URL (опционально)
          </label>
          <Input
            value={setupForm.flito_url}
            onChange={(e) =>
              setSetupForm({ ...setupForm, flito_url: e.target.value })
            }
            placeholder="http://127.0.0.1:8001"
            size="medium"
          />
        </div>

        {setupError && (
          <Callout variant="danger" title="Ошибка" description={setupError} />
        )}

        <div style={{ display: "flex", gap: 8, marginTop: 16 }}>
          <Button variant="primary" disabled={saving} onClick={saveSettings}>
            {saving ? "Сохранение…" : "Сохранить и войти"}
          </Button>
          <Button variant="secondary" disabled={saving} onClick={() => close()}>
            Отмена
          </Button>
        </div>
      </div>
    </div>
  );
}
