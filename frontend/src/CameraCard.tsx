import { Card, CardHeader, Button } from "@openuidev/react-ui";

export default function CameraCard() {
  return (
    <Card>
      <CardHeader title="Камера принтера" subtitle="живой поток (MJPEG)" />
      <div style={{ marginBottom: 8 }}>
        <a
          href="/api/printer/camera"
          download
          style={{ textDecoration: "none" }}
        >
          <Button variant="secondary">Скачать фото</Button>
        </a>
      </div>
      <img
        src="/api/printer/camera/stream"
        alt="Поток с камеры"
        style={{
          width: "100%",
          borderRadius: 8,
          border: "1px solid #2a2f3a",
          background: "#0b0d11",
          minHeight: 240,
          objectFit: "contain",
        }}
        onError={(e) => {
          (e.target as HTMLImageElement).style.opacity = "0.25";
        }}
      />
    </Card>
  );
}
