import CountUp from "./reactbits/CountUp";
import { useEffect, useMemo, useState } from "react";
import type { BufferGeometry } from "three";
import {
  defaults,
  exportSTL,
  loadGeometry,
  transformed,
  type Pose,
} from "./geometry";
import {
  Undo2,
  Redo2,
  Download,
  Upload,
  Layers,
  Box,
  RotateCcw,
} from "lucide-react";
import Viewport from "./Viewport";
import "./editor.css";

type Props = {
  file: File | null;
  onFile: (f: File | null) => void;
  busy: boolean;
  canSlice: boolean;
  volume?: [number, number, number];
  color?: string;
  onPrepare: (f: File) => Promise<string | undefined>;
};
export default function Editor({
  file,
  onFile,
  busy,
  onPrepare,
  canSlice,
  volume,
  color,
}: Props) {
  const [geometry, setGeometry] = useState<BufferGeometry>();
  const [error, setError] = useState("");
  const [history, setHistory] = useState([defaults]);
  const [bed, setBed] = useState(180);
  const [future, setFuture] = useState<Pose[]>([]);
  const [lay, setLay] = useState(false);
  const [section, setSection] = useState(100);
  const bounds = volume || [bed, bed, bed];
  const [wire, setWire] = useState(false);
  const [view, setView] = useState(0);
  const [notice, setNotice] = useState("");
  const pose = history[history.length - 1];
  const name = file?.name || "Шестерня · пример";
  useEffect(() => {
    let active = true;
    setError("");
    setNotice("");
    setGeometry(undefined);
    setHistory([defaults]);
    setFuture([]);
    setSection(100);
    setLay(false);
    loadGeometry(file)
      .then((g) => {
        if (!active) {
          g.dispose();
          return;
        }
        if (file && ["FLiTo.glb", "Hunyuan3D-2.1.glb"].includes(file.name)) {
          const extent = Math.max(...transformed(g, defaults).size);
          g.scale(100 / extent, 100 / extent, 100 / extent);
        }
        setGeometry(g);
      })
      .catch((e) => {
        if (active) setError(String(e));
      });
    return () => {
      active = false;
    };
  }, [file]);
  useEffect(() => () => geometry?.dispose(), [geometry]);
  const result = useMemo(
    () => geometry && transformed(geometry, pose),
    [geometry, pose],
  );
  function change(p: Partial<Pose>) {
    setNotice("");
    setFuture([]);
    setHistory((h) => [...h.slice(-49), { ...pose, ...p }]);
  }
  const fits = result?.size.every((v, i) => v > 0 && v <= bounds[i] + 0.0001);
  function undo() {
    if (history.length < 2) return;
    setFuture([pose, ...future]);
    setHistory(history.slice(0, -1));
    setNotice("");
  }
  function redo() {
    if (!future.length) return;
    setHistory([...history, future[0]]);
    setFuture(future.slice(1));
    setNotice("");
  }
  function download() {
    if (!result) return;
    const f = exportSTL(result.m, file?.name || "gear.stl");
    const a = document.createElement("a");
    a.href = URL.createObjectURL(f);
    a.download = f.name;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  }
  return (
    <section
      className="studio"
      onDragOver={(e) => e.preventDefault()}
      onDrop={(e) => {
        e.preventDefault();
        if (e.dataTransfer.files[0]) onFile(e.dataTransfer.files[0]);
      }}
    >
      <header>
        <div>
          <small>Редактор детали</small>
          <h2>{name}</h2>
        </div>
        <label className="import">
          <Upload />
          Открыть деталь
          <input
            type="file"
            accept=".stl,.3mf,.glb"
            hidden
            onChange={(e) => {
              if (e.target.files?.[0]) onFile(e.target.files[0]);
              e.target.value = "";
            }}
          />
        </label>
      </header>
      {error && (
        <p role="alert">
          {error} <button onClick={() => onFile(null)}>Вернуть пример</button>
        </p>
      )}
      {result && geometry && (
        <div className="workbench">
          <div className="stage">
            <Viewport
              mesh={result.m}
              width={bounds[0]}
              depth={bounds[1]}
              wire={wire}
              view={view}
              color={color}
              cut={section === 100 ? null : (result.size[2] * section) / 100}
              onFace={
                lay
                  ? (p) => {
                      change(p);
                      setLay(false);
                    }
                  : undefined
              }
            />
            {lay && (
              <div className="pickhint">
                Выберите грань, которая ляжет на стол
              </div>
            )}
            <nav>
              {["3D", "Сверху", "Спереди", "Сбоку"].map((v, i) => (
                <button
                  key={v}
                  aria-pressed={i === view}
                  onClick={() => setView(i)}
                >
                  {v}
                </button>
              ))}
              <button aria-pressed={wire} onClick={() => setWire(!wire)}>
                <Box />
                Каркас
              </button>
            </nav>
            <div className="section-slider">
              <Layers />
              <span>Сечение Z</span>
              <input
                aria-label="Сечение по высоте"
                type="range"
                min="1"
                max="100"
                value={section}
                disabled={lay}
                onChange={(e) => setSection(+e.target.value)}
              />
              <button title="Показать целиком" onClick={() => setSection(100)}>
                {section === 100
                  ? "Целиком"
                  : ((result.size[2] * section) / 100).toFixed(1) + " мм"}
              </button>
            </div>
            <footer>
              <CountUp
                to={geometry.attributes.position.count / 3}
                duration={0.45}
                separator=" "
              />{" "}
              граней · STL / 3MF / GLB
            </footer>
          </div>
          <aside>
            <div className="row">
              <strong>Рабочий объём</strong>
              {volume ? (
                <span>{volume.join(" × ")} мм</span>
              ) : (
                <select
                  aria-label="Объём печати"
                  value={bed}
                  onChange={(e) => setBed(+e.target.value)}
                >
                  {[180, 256, 300, 350].map((v) => (
                    <option value={v} key={v}>
                      {v}³ мм
                    </option>
                  ))}
                </select>
              )}
            </div>
            <div className="dimensions">
              {result.size.map((v) => v.toFixed(1)).join(" × ")} мм
            </div>
            <div className="size-fields">
              {result.size.map((value, i) => (
                <label key={i}>
                  {"XYZ"[i]}
                  <input
                    aria-label={"Размер " + "XYZ"[i]}
                    type="number"
                    step="any"
                    min=".01"
                    key={value}
                    defaultValue={+value.toFixed(2)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") e.currentTarget.blur();
                    }}
                    onBlur={(e) => {
                      const target = +e.target.value;
                      if (
                        target > 0 &&
                        target < 10000 &&
                        target !== +value.toFixed(2)
                      )
                        change({ scale: (pose.scale * target) / value });
                      else e.target.value = String(+value.toFixed(2));
                    }}
                  />
                </label>
              ))}
            </div>
            <small>Размеры связаны · мм</small>
            <div className="row">
              Масштаб, %{" "}
              <input
                type="number"
                aria-label="Масштаб"
                min=".001"
                step="any"
                value={+pose.scale.toFixed(3)}
                onChange={(e) => {
                  const scale = +e.target.value;
                  if (scale > 0 && scale <= 100000) change({ scale });
                }}
              />
              <button
                onClick={() =>
                  change({
                    scale: +(
                      pose.scale *
                      0.9 *
                      Math.min(...result.size.map((v, i) => bounds[i] / v))
                    ).toFixed(4),
                  })
                }
              >
                Вписать
              </button>
            </div>
            <div className="row">
              <strong>Поворот, °</strong>
              <button
                disabled={history.length === 1}
                title="Отмена"
                aria-label="Отмена"
                onClick={undo}
              >
                <Undo2 />
              </button>
              <button
                disabled={!future.length}
                title="Повторить"
                aria-label="Повторить"
                onClick={redo}
              >
                <Redo2 />
              </button>
              <button onClick={() => change(defaults)}>
                <RotateCcw />
                Сброс
              </button>
            </div>
            {(["x", "y", "z"] as const).map((k) => (
              <div key={k} className="row">
                <b>{k.toUpperCase()}</b>
                <input
                  aria-label={"Поворот " + k}
                  type="range"
                  min="-180"
                  max="180"
                  value={+pose[k].toFixed(3)}
                  onChange={(e) => change({ [k]: +e.target.value })}
                />
                <input
                  type="number"
                  aria-label={"Угол " + k}
                  value={+pose[k].toFixed(3)}
                  onChange={(e) => change({ [k]: +e.target.value % 360 })}
                />
                <button
                  onClick={() => change({ [k]: ((pose[k] + 630) % 360) - 180 })}
                >
                  +90°
                </button>
              </div>
            ))}
            <button
              aria-pressed={lay}
              onClick={() => {
                setLay(!lay);
                setSection(100);
              }}
            >
              {lay ? "Отменить выбор грани" : "Уложить на грань"}
            </button>
            <div className={fits ? "ok" : "warn"}>
              {fits
                ? "По центру стола · Z = 0"
                : "Проверьте размер или впишите деталь"}
            </div>
            <div className="row">
              <button onClick={download}>
                <Download />
                STL
              </button>
              <button
                className="primary"
                disabled={
                  !fits || busy || !file || !canSlice || lay || section < 100
                }
                onClick={async () => {
                  try {
                    setNotice("Нарезка в OrcaSlicer…");
                    const remote = await onPrepare(
                      exportSTL(result.m, file!.name),
                    );
                    setNotice(
                      remote
                        ? "На SD · " + remote
                        : "Ошибка подготовки · см. журнал управления",
                    );
                  } catch (e) {
                    setNotice(String(e));
                  }
                }}
              >
                Нарезать на SD
              </button>
            </div>
            {section < 100 ? (
              <small>
                Сечение только для просмотра. Для нарезки нажмите «Целиком».
              </small>
            ) : !file ? (
              <small>Загрузите деталь для нарезки</small>
            ) : !canSlice ? (
              <small>Выберите принтер, сопло, слой и материал</small>
            ) : null}
            {notice && <div role="status">{notice}</div>}
          </aside>
        </div>
      )}
    </section>
  );
}
