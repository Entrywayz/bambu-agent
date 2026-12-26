import { Card, CardHeader, Tag } from "@openuidev/react-ui";
export default function ServicesCard({ availability }: { availability: any }) {
  return (
    <Card>
      <CardHeader title="Доступность" subtitle="модели и сервисы" />
      <p>
        <Tag
          variant={availability?.generation ? "info" : "neutral"}
          text="Hunyuan3D 2.1"
        />{" "}
        {availability?.generation ? "по запросу" : "отключён"}
      </p>
      <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
        <div
          style={{
            display: "flex",
            alignItems: "center",
            gap: 8,
            flexWrap: "wrap",
          }}
        >
          <Tag
            variant={availability?.flito?.available ? "success" : "neutral"}
            text="FLiTo"
          />
          <span style={{ fontSize: 13, opacity: 0.85 }}>
            {availability?.flito?.available
              ? availability.flito.url
              : availability?.generation
                ? "по запросу"
                : "отключён"}
          </span>
        </div>
        <div
          style={{
            display: "flex",
            alignItems: "center",
            gap: 8,
            flexWrap: "wrap",
          }}
        >
          <Tag
            variant={
              availability?.printer?.mcp_connected ? "success" : "danger"
            }
            text="MCP · принтер"
          />
          <span style={{ fontSize: 13, opacity: 0.85 }}>
            {availability?.printer?.mcp_connected
              ? `подключён · ${availability.printer.host}`
              : "нет связи"}
          </span>
        </div>
      </div>
    </Card>
  );
}
