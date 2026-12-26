import { useState, useRef } from "react";
import { api } from "./api";
import {
  Card,
  CardHeader,
  Button,
  TextContent,
  Callout,
} from "@openuidev/react-ui";
import SplatViewer from "./SplatViewer";

export default function GenerationCard({
  onMesh,
  enabled,
  draftAvailable,
}: {
  enabled: boolean;
  draftAvailable: boolean;
  onMesh: (file: File) => void;
}) {
  const [generating, setGenerating] = useState(false);
  const [flitoResult, setFlitoResult] = useState<Record<string, any> | null>(
    null,
  );
  const [generationError, setGenerationError] = useState<string>("");
  const flitoFileRef = useRef<HTMLInputElement>(null);
  const [stage, setStage] = useState("");
  const generate = async (final: boolean) => {
    const f = flitoFileRef.current?.files?.[0];
    if (!f) {
      setGenerationError("Выберите изображение");
      return;
    }
    setGenerating(true);
    setGenerationError("");
    setStage(
      final
        ? "Hunyuan3D 2.1 · строю финальную сетку…"
        : "FLiTo · готовлю набросок…",
    );
    setFlitoResult(null);
    try {
      const fd = new FormData();
      fd.append("file", f);
      if (final) {
        const response = await fetch("/api/hunyuan/generate", {
          method: "POST",
          body: fd,
        });
        if (!response.ok)
          throw Error((await response.json()).detail || "Ошибка генерации");
        onMesh(new File([await response.blob()], "Hunyuan3D-2.1.glb"));
        return;
      }
      const r = await api<any>("/api/flito/generate", {
        method: "POST",
        body: fd,
      });
      setFlitoResult(r);
    } catch (e: any) {
      setGenerationError(e.message);
    } finally {
      setGenerating(false);
    }
  };

  async function decode() {
    setStage("FLiTo · извлекаю сетку…");
    setGenerating(true);
    setGenerationError("");
    try {
      const params = new URLSearchParams({
        result_id: flitoResult!.result_id,
        model_id: flitoResult!.model_id || "a",
      });
      const { url } = await api("/api/flito/mesh?" + params, {
        method: "POST",
      });
      const res = await fetch(url);
      if (!res.ok) throw Error("Ошибка загрузки сетки");
      onMesh(new File([await res.blob()], "FLiTo.glb"));
    } catch (e) {
      setGenerationError(String(e));
    } finally {
      setGenerating(false);
    }
  }

  return (
    <Card>
      <CardHeader
        title="Деталь по изображению"
        subtitle={
          enabled
            ? "Оба этапа используют исходное фото. Финал заменит текущую деталь в редакторе."
            : "Для локальной генерации запустите панель с --3d на компьютере с GPU."
        }
      />
      <div style={{ margin: "8px 0" }}>
        <input
          ref={flitoFileRef}
          disabled={generating}
          onChange={() => {
            setFlitoResult(null);
            setGenerationError("");
          }}
          type="file"
          accept="image/*"
          style={{ fontSize: 13, color: "#e6e8ee" }}
        />
        <div style={{ marginTop: 8 }}>
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
            <Button
              variant="secondary"
              disabled={generating || !(enabled || draftAvailable)}
              onClick={() => generate(false)}
            >
              Набросок · FLiTo
            </Button>
            <Button
              variant="primary"
              disabled={generating || !enabled}
              onClick={() => generate(true)}
            >
              Финал · Hunyuan3D 2.1
            </Button>
          </div>
          {generating && <p role="status">{stage}</p>}
        </div>
      </div>
      {generationError && (
        <Callout
          variant="danger"
          title="Генерация"
          description={generationError}
        />
      )}
      {flitoResult && (
        <div style={{ marginTop: 10 }}>
          <TextContent variant="sunk">
            <div style={{ fontSize: 13, lineHeight: 1.7 }}>
              Готово · result_id: <strong>{flitoResult.result_id}</strong>
              {flitoResult.ply_url_abs && (
                <div>
                  <a
                    href={flitoResult.ply_url_abs}
                    target="_blank"
                    rel="noreferrer"
                    style={{ color: "#4f8cff" }}
                  >
                    Скачать .ply
                  </a>
                </div>
              )}
              {flitoResult.spz_url_abs && (
                <div>
                  <a
                    href={flitoResult.spz_url_abs}
                    target="_blank"
                    rel="noreferrer"
                    style={{ color: "#4f8cff" }}
                  >
                    Скачать .spz
                  </a>
                </div>
              )}
            </div>
          </TextContent>
          <Button disabled={generating} onClick={decode}>
            Создать сетку для редактора
          </Button>{" "}
          {flitoResult.ply_url_abs && (
            <div style={{ marginTop: 10 }}>
              <SplatViewer url={flitoResult.ply_url_abs} />
            </div>
          )}
        </div>
      )}
    </Card>
  );
}
