import { useEffect, useRef, useState } from "react";
import AnimatedList from "./reactbits/AnimatedList";
import CountUp from "./reactbits/CountUp";
import { Cable, ChevronDown } from "lucide-react";
export type Tray = {
  slot: number;
  global_slot: number;
  unit: number;
  filament_type: string;
  color_hex: string | null;
  color: string;
  remaining_percent: number | null;
  tray_sub_brands: string | null;
};
export function trayColor(tray?: Tray) {
  const hex = tray?.color_hex?.slice(0, 6);
  return hex && /^[a-f\d]{6}$/i.test(hex) ? "#" + hex : undefined;
}
export default function FilamentCard({
  trays = [],
  amsSlot,
  setAmsSlot,
  current,
}: {
  trays?: Tray[];
  amsSlot: number | null;
  setAmsSlot: (n: number | null) => void;
  current?: string;
}) {
  const [open, setOpen] = useState(false);
  const wrap = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!open) return;
    wrap.current
      ?.querySelector<HTMLElement>("[role=listbox]")
      ?.focus({ preventScroll: true });
    const dismiss = (e: PointerEvent) => {
      if (!wrap.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("pointerdown", dismiss);
    return () => document.removeEventListener("pointerdown", dismiss);
  }, [open]);
  const active = trays.filter(
    (t) =>
      t.filament_type &&
      t.filament_type !== "empty" &&
      Number.isInteger(t.global_slot),
  );
  const selected = active.find((t) => t.global_slot === amsSlot);
  const name = (t: Tray) =>
    String(t.unit + 1) + "." + String(t.slot + 1) + " · " + t.filament_type;
  const options = [
    {
      id: -1,
      title: "Внешняя катушка",
      icon: <Cable />,
      description: "Без AMS",
      meta: "",
    },
    ...active.map((t) => ({
      id: t.global_slot,
      title: name(t),
      icon: <i style={{ background: trayColor(t) }} />,
      description: [
        t.tray_sub_brands || "Катушка",
        String(t.global_slot) === String(current) ? "В работе" : "",
      ]
        .filter(Boolean)
        .join(" · "),
      meta:
        t.remaining_percent != null &&
        t.remaining_percent >= 0 &&
        t.remaining_percent <= 100
          ? t.remaining_percent + "%"
          : "",
    })),
  ];
  return (
    <section className="spools" aria-label="Подача пластика">
      <strong>AMS</strong>
      <div
        ref={wrap}
        className="tray-picker"
        onKeyDown={(e) => {
          if (e.key === "Escape") {
            setOpen(false);
            trigger.current?.focus();
          }
        }}
        onBlur={(e) => {
          if (!e.currentTarget.contains(e.relatedTarget)) setOpen(false);
        }}
      >
        <button
          ref={trigger}
          aria-haspopup="listbox"
          aria-expanded={open}
          onClick={() => setOpen(!open)}
        >
          {selected ? (
            <>
              <i style={{ background: trayColor(selected) }} />
              {name(selected)}
            </>
          ) : amsSlot === null ? (
            <>
              <Cable />
              Внешняя катушка
            </>
          ) : (
            "Проверьте слот"
          )}
          <ChevronDown />
        </button>
        {open && (
          <div className="tray-popup">
            <AnimatedList
              width="100%"
              maxHeight={285}
              animation="fade"
              showGradients={false}
              selectOnHover={false}
              frame={false}
              radius={8}
              gap={4}
              accentColor="#70dfc4"
              items={options}
              initialSelectedIndex={options.findIndex(
                (o) => o.id === (amsSlot ?? -1),
              )}
              onItemSelect={(_, index) => {
                const slot = options[index].id;
                setAmsSlot(slot < 0 ? null : slot);
                setOpen(false);
                trigger.current?.focus();
              }}
            />
          </div>
        )}
      </div>
      {trays.map((t) => {
        const empty = !active.includes(t);
        const remain = t.remaining_percent;
        return (
          <button
            key={t.global_slot}
            title={t.tray_sub_brands || t.filament_type}
            disabled={empty}
            aria-pressed={amsSlot === t.global_slot}
            onClick={() => setAmsSlot(t.global_slot)}
          >
            <i style={{ background: trayColor(t) || "#70767e" }} />
            {t.unit + 1}.{t.slot + 1} {empty ? "Пусто" : t.filament_type}
            {!empty && remain != null && remain >= 0 && remain <= 100 && (
              <CountUp to={Number(remain)} duration={0.36} suffix="%" />
            )}
            {String(t.global_slot) === String(current) && <span>В работе</span>}
          </button>
        );
      })}
      {!trays.length && <span>Нет данных AMS</span>}
      {amsSlot !== null && <span>3MF · нужен Developer Mode</span>}
    </section>
  );
}
