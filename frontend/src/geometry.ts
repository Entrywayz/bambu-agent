import * as T from "three";
import { STLLoader } from "three/addons/loaders/STLLoader.js";
import { STLExporter } from "three/addons/exporters/STLExporter.js";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { ThreeMFLoader } from "three/addons/loaders/3MFLoader.js";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";

export const defaults = { x: 0, y: 0, z: 0, scale: 100 };
export type Pose = typeof defaults;
function gear() {
  const shape = new T.Shape();
  for (let i = 0; i < 80; i++) {
    const a = (i * Math.PI) / 40,
      r = i % 4 < 2 ? 54 : 46;
    if (i === 0) shape.moveTo(r, 0);
    else shape.lineTo(r * Math.cos(a), r * Math.sin(a));
  }
  shape.closePath();
  for (let i = 0; i < 7; i++) {
    const hole = new T.Path(),
      a = (i * Math.PI) / 3;
    hole.absarc(
      i ? 31 * Math.cos(a) : 0,
      i ? 31 * Math.sin(a) : 0,
      i ? 8 : 13,
      0,
      Math.PI * 2,
      true,
    );
    shape.holes.push(hole);
  }
  return new T.ExtrudeGeometry(shape, {
    depth: 14,
    bevelThickness: 1,
    bevelSize: 1,
    bevelSegments: 3,
    curveSegments: 32,
  });
}

export async function loadGeometry(file: File | null) {
  if (!file) return gear().center();
  const raw = await file.arrayBuffer();
  const ext = file.name.split(".").pop()?.toLowerCase();
  let g: T.BufferGeometry;
  if (ext === "stl") g = new STLLoader().parse(raw);
  else {
    if (ext !== "glb" && ext !== "3mf")
      throw Error("Выберите STL, GLB или 3MF");
    const root =
      ext === "3mf"
        ? new ThreeMFLoader().parse(raw)
        : (await new GLTFLoader().parseAsync(raw, "")).scene;
    root.updateMatrixWorld(true);
    const parts: T.BufferGeometry[] = [];
    root.traverse((obj) => {
      if (!(obj instanceof T.Mesh)) return;
      const part = obj.geometry.index
        ? obj.geometry.toNonIndexed()
        : obj.geometry.clone();
      for (const key of Object.keys(part.attributes))
        if (key !== "position") part.deleteAttribute(key);
      part.applyMatrix4(obj.matrixWorld);
      parts.push(part);
    });
    if (!parts.length) throw Error("В файле нет треугольников");
    g = mergeGeometries(parts);
    if (ext === "glb") g.rotateX(Math.PI / 2).scale(1000, 1000, 1000);
  }
  if (!g?.attributes.position?.count) throw Error("Пустая сетка");
  g.center();
  g.computeVertexNormals();
  g.computeBoundingSphere();
  if (!Number.isFinite(g.boundingSphere!.radius) || !g.boundingSphere!.radius)
    throw Error("Повреждённая геометрия");
  return g;
}
export function transformed(g: T.BufferGeometry, pose: Pose) {
  const m = new T.Mesh(g);
  m.rotation.set(
    ...([pose.x, pose.y, pose.z].map(T.MathUtils.degToRad) as [
      number,
      number,
      number,
    ]),
  );
  m.scale.setScalar(pose.scale / 100);
  const box = new T.Box3().setFromObject(m, true);
  m.position.copy(box.getCenter(new T.Vector3())).negate();
  m.position.z = -box.min.z;
  m.updateMatrixWorld();
  return { m, size: box.getSize(new T.Vector3()).toArray() };
}
export function exportSTL(mesh: T.Mesh, name: string) {
  const data = new STLExporter().parse(mesh, { binary: true });
  return new File(
    [data.buffer as ArrayBuffer],
    name.replace(/\.[^.]+$/, "") + ".stl",
    { type: "model/stl" },
  );
}
