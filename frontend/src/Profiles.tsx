import { useEffect, useState } from "react";
import {
  RefreshCw,
  Printer,
  Layers3,
  CircleDot,
  Component,
} from "lucide-react";
import { api } from "./api";
import type { Tray } from "./FilamentCard";
type Machine = {
  name: string;
  model: string;
  nozzle: string;
  standard: string;
  material: string;
  base: string;
  volume: [number, number, number];
};
type Preset = { name: string; compatible: string[]; material?: string };
type Catalog = { machine: Machine[]; process: Preset[]; filament: Preset[] };
type Selection = { machine: string; process: string; filament: string };
const empty = { machine: "", process: "", filament: "" };
const key = "orca.selection.v1";
const sorted = <T extends { name: string }>(items: T[]) =>
  [...items].sort((a, b) =>
    a.name.localeCompare(b.name, undefined, { numeric: true }),
  );
export function useProfiles(tray?: Tray) {
  const [catalog, setCatalog] = useState<Catalog>();
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const [choice, setChoice] = useState<Selection>(() => {
    try {
      return JSON.parse(localStorage.getItem(key) || "null") || empty;
    } catch {
      return empty;
    }
  });
  async function refresh(force = false) {
    setLoading(true);
    try {
      const data = await api<Catalog>(
        "/api/orca/profiles" + (force ? "?refresh=true" : ""),
      );
      setCatalog(data);
      setError(
        data.machine.length ? "" : "Профили Bambu Lab не найдены в OrcaSlicer",
      );
    } catch {
      setError("Нет доступа к профилям OrcaSlicer");
    } finally {
      setLoading(false);
    }
  }
  useEffect(() => {
    refresh();
  }, []);
  const machines = sorted(catalog?.machine || []);
  const machine = machines.find((m) => m.name === choice.machine);
  const compatible = (p: Preset) =>
    !!machine &&
    (!p.compatible.length ||
      p.compatible.includes(machine.name) ||
      p.compatible.includes(machine.base));
  const processes = sorted(catalog?.process.filter(compatible) || []);
  const filaments = sorted(
    catalog?.filament.filter(
      (p) =>
        compatible(p) &&
        (!tray ||
          p.material?.toUpperCase() === tray.filament_type.toUpperCase()),
    ) || [],
  );
  const process =
    processes.find((p) => p.name === choice.process) ||
    processes.find((p) => p.name === machine?.standard) ||
    processes.find((p) => p.name.includes("Standard"));
  const filament =
    filaments.find((p) => p.name === choice.filament) ||
    filaments.find((p) => p.name === machine?.material) ||
    filaments.find((p) => p.name.startsWith("Generic "));
  const values = {
    machine: machine?.name || "",
    process: process?.name || "",
    filament: filament?.name || "",
  };
  function choose(p: Partial<Selection>) {
    const next = { ...(p.machine !== undefined ? empty : values), ...p };
    setChoice(next);
    localStorage.setItem(key, JSON.stringify(next));
  }
  return {
    values,
    machines,
    machine,
    processes,
    filaments,
    choose,
    refresh,
    error,
    loading,
    ready: !!(machine && filament && process),
  };
}
export default function Profiles({
  profiles,
  refreshAMS,
}: {
  profiles: ReturnType<typeof useProfiles>;
  refreshAMS: () => void;
}) {
  const {
    machines,
    machine,
    values,
    choose,
    filaments,
    processes,
    error,
    loading,
    refresh,
  } = profiles;
  const models = [...new Set(machines.map((m) => m.model))];
  const options = machines.filter((m) => m.model === machine?.model);
  return (
    <section className="presets" aria-label="Профили OrcaSlicer">
      <label>
        <span>
          <Printer />
          Принтер
        </span>
        <select
          value={machine?.model || ""}
          onChange={(e) => {
            const variants = machines.filter((m) => m.model === e.target.value);
            choose({
              machine: (
                variants.find((m) => Number(m.nozzle) === 0.4) || variants[0]
              ).name,
            });
          }}
        >
          <option value="" disabled>
            {loading ? "Загрузка…" : "Выберите принтер"}
          </option>
          {models.map((m) => (
            <option key={m}>{m}</option>
          ))}
        </select>
      </label>
      <label>
        <span>
          <Component />
          Сопло
        </span>
        <select
          disabled={!machine}
          value={values.machine}
          onChange={(e) => choose({ machine: e.target.value })}
        >
          {options.map((m) => (
            <option key={m.name} value={m.name}>
              {m.nozzle} мм
              {options.filter((o) => o.nozzle === m.nozzle).length > 1
                ? " · " + m.name
                : ""}
            </option>
          ))}
        </select>
      </label>
      <label>
        <span>
          <Layers3 />
          Профиль слоя
        </span>
        <select
          disabled={!machine}
          value={values.process}
          onChange={(e) => choose({ process: e.target.value })}
        >
          <option disabled value="">
            Выберите процесс
          </option>
          {processes.map((p) => (
            <option key={p.name}>{p.name}</option>
          ))}
        </select>
      </label>
      <label>
        <span>
          <CircleDot />
          Пластик
        </span>
        <select
          disabled={!machine}
          value={values.filament}
          onChange={(e) => choose({ filament: e.target.value })}
        >
          <option disabled value="">
            Выберите материал
          </option>
          {filaments.map((p) => (
            <option key={p.name}>{p.name}</option>
          ))}
        </select>
      </label>
      <button
        aria-label="Обновить профили и AMS"
        title="Обновить профили и AMS"
        disabled={loading}
        onClick={() => {
          refresh(true);
          refreshAMS();
        }}
      >
        <RefreshCw />
      </button>
      {(error || (machine && !filaments.length)) && (
        <span className="warn">
          {error || "Нет совместимого пластика для этого сопла и слота AMS"}
        </span>
      )}
    </section>
  );
}
