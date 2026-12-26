import { useEffect, useState } from "react";
import { api } from "./api";
import "./resources.css";

type Values = Record<
  "memory" | "swap" | "jobs" | "steps" | "resolution" | "chunks",
  number
>;
type Profile = { values: Values; defaults: Values; generation: boolean };
export default function Resources() {
  const [profile, setProfile] = useState<Profile>();
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    api<Profile>("/api/hardware")
      .then(setProfile)
      .catch((e) => setMessage(String(e)));
  }, []);
  if (!profile) return <p role="status">{message || "Загрузка профиля…"}</p>;
  const { values: v } = profile;
  function change(key: keyof Values, value: number) {
    setProfile(
      (prev) => prev && { ...prev, values: { ...prev.values, [key]: value } },
    );
    setMessage("");
  }
  function slider(
    key: keyof Values,
    title: string,
    min: number,
    max: number,
    step = 1,
    unit = "",
  ) {
    return (
      <label>
        <span>
          {title}
          <output>
            {v[key]} {unit}
          </output>
        </span>
        <input
          aria-label={title}
          type="range"
          min={min}
          max={max}
          step={step}
          value={v[key]}
          onChange={(e) => change(key, +e.target.value)}
        />
      </label>
    );
  }
  async function save() {
    setBusy(true);
    try {
      await api("/api/hardware", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(v),
      });
      setMessage(
        "Сохранено в data/hardware.json. Для применения лимитов WSL2 запустите start-5060-ti.bat на целевом ПК.",
      );
    } catch (e) {
      setMessage(String(e));
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className="studio resources">
      <header>
        <div>
          <small>ПРОФИЛЬ ГЕНЕРАЦИИ</small>
          <h2>GeForce RTX 5060 Ti · 16 ГБ</h2>
        </div>
        <span>
          {profile.generation ? "Генерация включена" : "Генерация отключена"} ·
          Windows 11 / WSL2
        </span>
      </header>
      <div className="resource-grid">
        <article>
          <h3>Память WSL2</h3>
          <div className="allocation">
            <i style={{ width: (v.memory / 32) * 100 + "%" }} />
          </div>
          <div className="legend">
            <span>WSL2 до {v.memory} ГБ</span>
            <span>Windows от {32 - v.memory} ГБ</span>
          </div>
          {slider("memory", "Лимит ОЗУ", 8, 28, 1, "ГБ")}
          {slider("swap", "Подкачка WSL2", 0, 100, 1, "ГБ")}
          <p>
            Лимиты действуют на все дистрибутивы WSL2. Для записи настроек нужно{" "}
            {v.swap + 10} ГБ свободного места на диске подкачки.
          </p>
        </article>
        <article>
          <h3>FLiTo · набросок</h3>
          <strong>CUDA 12.8 · SM 12.0</strong>
          {slider("jobs", "Задачи сборки", 1, 4)}
          <p>
            Для 32 ГБ ОЗУ оставьте одну задачу. Изменение действует при
            следующей сборке расширений.
          </p>
          <p>
            Перед финальной генерацией панель освобождает память запущенного ею
            FLiTo.
          </p>
        </article>
        <article>
          <h3>Hunyuan3D · финал</h3>
          <label>
            Разрешение сетки
            <select
              value={v.resolution}
              onChange={(e) => change("resolution", +e.target.value)}
            >
              {[128, 256, 384, 512].map((n) => (
                <option key={n} value={n}>
                  {n}³
                </option>
              ))}
            </select>
          </label>
          {slider("steps", "Шаги генерации", 10, 80)}
          {slider("chunks", "Точек за проход", 1000, 12000, 500)}
          <p>
            Новые значения применяются к следующей детали. При нехватке
            видеопамяти уменьшите разрешение и число точек.
          </p>
        </article>
      </div>
      <div className="actions">
        <button
          disabled={busy}
          onClick={() => {
            setProfile({ ...profile, values: profile.defaults });
            setMessage(
              "Загружены исходные значения. Сохраните изменения для применения.",
            );
          }}
        >
          По умолчанию
        </button>
        <button className="primary" disabled={busy} onClick={save}>
          Сохранить профиль
        </button>
      </div>
      <p role="status">
        {message ||
          "Сохранение не запускает модели и не меняет параметры Windows на этом компьютере."}
      </p>
    </section>
  );
}
