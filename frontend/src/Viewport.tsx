import { useEffect, useRef, useState } from "react";
import * as T from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import type { Pose } from "./geometry";

type Context = {
  scene: T.Scene;
  render: () => void;
  camera: T.PerspectiveCamera;
  orbit: OrbitControls;
  canvas: HTMLCanvasElement;
};
type Props = {
  mesh: T.Mesh;
  width: number;
  depth: number;
  wire: boolean;
  view: number;
  color?: string;
  cut: number | null;
  onFace?: (pose: Partial<Pose>) => void;
};
export default function Viewport({
  mesh,
  width,
  depth,
  wire,
  view,
  color,
  cut,
  onFace,
}: Props) {
  const host = useRef<HTMLDivElement>(null);
  const current = useRef<Context | null>(null);
  const [failed, setFailed] = useState(false);
  const bed = Math.max(width, depth);
  useEffect(() => {
    const div = host.current!;
    let renderer: T.WebGLRenderer;
    try {
      renderer = new T.WebGLRenderer({ alpha: true, antialias: true });
    } catch {
      setFailed(true);
      return;
    }
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.localClippingEnabled = true;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = T.PCFSoftShadowMap;
    div.appendChild(renderer.domElement);
    const scene = new T.Scene(),
      camera = new T.PerspectiveCamera(36, 1, 0.1, bed * 40);
    camera.up.set(0, 0, 1);
    camera.position.set(0.82, -1.23, 1.04).multiplyScalar(bed);
    const orbit = new OrbitControls(camera, renderer.domElement);
    orbit.target.set(0, 0, bed * 0.09);
    orbit.update();
    const grid = new T.GridHelper(
      bed,
      Math.round(bed / 10),
      0x6a8888,
      0x40505a,
    );
    grid.scale.set(width / bed, 1, depth / bed);
    grid.rotateX(Math.PI / 2);
    const plate = new T.Mesh(
      new T.BoxGeometry(width, depth, 3),
      new T.MeshStandardMaterial({ color: 0x242e34, roughness: 0.8 }),
    );
    plate.position.z = -1.6;
    plate.receiveShadow = true;
    const light = new T.DirectionalLight(0xfff0da, 2.4);
    light.position.set(-2, -3, 6).multiplyScalar(bed);
    light.castShadow = true;
    Object.assign(light.shadow.camera, {
      left: -bed,
      right: bed,
      top: bed,
      bottom: -bed,
      far: bed * 12,
    });
    light.shadow.camera.updateProjectionMatrix();
    light.shadow.mapSize.set(1024, 1024);
    light.shadow.normalBias = 0.15;
    const rim = new T.DirectionalLight(0xd0eaff, 2.6);
    rim.position.set(1, 3, 2);
    scene.add(
      grid,
      plate,
      light,
      rim,
      new T.HemisphereLight(0xf1ffff, 0x839bb0, 1.25),
    );
    const render = () => renderer.render(scene, camera);
    current.current = {
      scene,
      render,
      camera,
      orbit,
      canvas: renderer.domElement,
    };
    orbit.addEventListener("change", render);
    const resize = new ResizeObserver(() => {
      if (!div.clientWidth || !div.clientHeight) return;
      camera.aspect = div.clientWidth / div.clientHeight;
      camera.updateProjectionMatrix();
      renderer.setSize(div.clientWidth, div.clientHeight);
      render();
    });
    resize.observe(div);
    return () => {
      current.current = null;
      resize.disconnect();
      orbit.dispose();
      grid.dispose();
      light.shadow.dispose();
      plate.geometry.dispose();
      plate.material.dispose();
      renderer.dispose();
      renderer.domElement.remove();
    };
  }, [width, depth, bed]);
  useEffect(() => {
    const ctx = current.current;
    if (!ctx) return;
    const { camera, orbit } = ctx;
    const from = camera.position.clone(),
      target = orbit.target.clone();
    const to = [
      new T.Vector3(0.82, -1.23, 1.04),
      new T.Vector3(0, -0.001, 1.88),
      new T.Vector3(0, -1.85, 0.13),
      new T.Vector3(1.85, 0, 0.13),
    ][view].multiplyScalar(bed);
    const start = performance.now(),
      duration = matchMedia("(prefers-reduced-motion: reduce)").matches
        ? 0
        : 340;
    let frame = 0;
    function animate(now: number) {
      const t = duration ? Math.min(1, (now - start) / duration) : 1,
        f = 1 - Math.pow(1 - t, 3);
      camera.position.lerpVectors(from, to, f);
      orbit.target.lerpVectors(
        target,
        new T.Vector3(0, 0, view === 1 ? 0 : bed * 0.09),
        f,
      );
      orbit.update();
      if (t < 1) frame = requestAnimationFrame(animate);
    }
    frame = requestAnimationFrame(animate);
    return () => cancelAnimationFrame(frame);
  }, [view, bed, width, depth]);
  useEffect(() => {
    const ctx = current.current;
    if (!ctx) return;
    const material = new T.MeshStandardMaterial({
      color: color || 0x45c2ad,
      roughness: 0.45,
      metalness: 0.1,
      wireframe: wire,
      side: T.DoubleSide,
      clippingPlanes:
        cut === null ? [] : [new T.Plane(new T.Vector3(0, 0, -1), cut)],
      clipShadows: true,
    });
    mesh.castShadow = true;
    mesh.material = material;
    ctx.scene.add(mesh);
    ctx.render();
    return () => {
      ctx.scene.remove(mesh);
      material.dispose();
    };
  }, [mesh, wire, color, cut, width, depth]);
  useEffect(() => {
    const ctx = current.current;
    if (!ctx || !onFace) return;
    const { canvas, camera, orbit } = ctx;
    orbit.enabled = false;
    function pick(event: MouseEvent) {
      const box = canvas.getBoundingClientRect();
      const ray = new T.Raycaster();
      ray.setFromCamera(
        new T.Vector2(
          ((event.clientX - box.left) / box.width) * 2 - 1,
          1 - ((event.clientY - box.top) / box.height) * 2,
        ),
        camera,
      );
      const hit = ray.intersectObject(mesh)[0];
      if (!hit?.face) return;
      const normal = hit.face.normal
        .clone()
        .applyNormalMatrix(new T.Matrix3().getNormalMatrix(mesh.matrixWorld));
      const q = new T.Quaternion()
        .setFromUnitVectors(normal, new T.Vector3(0, 0, -1))
        .multiply(mesh.quaternion);
      const e = new T.Euler().setFromQuaternion(q);
      onFace?.({
        x: T.MathUtils.radToDeg(e.x),
        y: T.MathUtils.radToDeg(e.y),
        z: T.MathUtils.radToDeg(e.z),
      });
    }
    canvas.addEventListener("click", pick);
    return () => {
      canvas.removeEventListener("click", pick);
      orbit.enabled = true;
    };
  }, [onFace, mesh, width, depth]);
  return (
    <div
      ref={host}
      className="viewport"
      style={{ cursor: onFace ? "crosshair" : "grab" }}
    >
      {failed && "Для просмотра включите WebGL 2 в браузере"}
    </div>
  );
}
