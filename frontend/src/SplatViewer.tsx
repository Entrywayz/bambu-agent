import { useEffect, useRef, useState } from "react";
import * as GaussianSplats3D from "@mkkellogg/gaussian-splats-3d";

/**
 * Мини 3D-просмотрщик для результата FLiTo (.ply / .spz — 3D-гауссы).
 * Вращение мышью (OrbitControls), колёсико — зум, ПКМ — панорама.
 */
export default function SplatViewer({ url }: { url: string }) {
  const containerRef = useRef<HTMLDivElement>(null);
  const viewerRef = useRef<any>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;
    let disposed = false;
    setError("");

    const viewer = new GaussianSplats3D.Viewer({
      rootElement: container,
      selfDrivenMode: true,
      cameraUp: [0, 1, 0],
      initialCameraPosition: [2, 1, 2],
      initialCameraLookAt: [0, 0, 0],
      useBuiltInControls: true,
    });
    viewerRef.current = viewer;

    (async () => {
      try {
        await viewer.init();
        await viewer.addSplatScene(url, { showLoadingUI: true, progressiveLoad: false });
        if (!disposed) viewer.start();
      } catch (e: any) {
        console.error("SplatViewer:", e);
        setError("Не удалось загрузить модель");
      }
    })();

    return () => {
      disposed = true;
      try {
        viewerRef.current?.dispose();
      } catch {}
      viewerRef.current = null;
    };
  }, [url]);

  return (
    <div style={{ position: "relative", width: "100%", height: 340, background: "#0b0d11", borderRadius: 8, overflow: "hidden", border: "1px solid #2a2f3a" }}>
      <div ref={containerRef} style={{ width: "100%", height: "100%" }} />
      {error && (
        <div style={{ position: "absolute", inset: 0, display: "flex", alignItems: "center", justifyContent: "center", fontSize: 13, opacity: 0.7 }}>
          {error}
        </div>
      )}
    </div>
  );
}
