import * as THREE from "three";
import { BRIDGE_TOLL } from "../journey";
import type { ScenePalette } from "../../palette";

// The display is part of the overhead reader, facing the approaching camera.
export function createTollGate(tollX: number, palette: ScenePalette) {
  const group = new THREE.Group();
  group.name = "bridge-toll-reader";
  group.position.x = tollX;
  const panel = document.createElement("canvas");
  panel.width = 1280;
  panel.height = 256;
  const ctx = panel.getContext("2d")!;
  const texture = new THREE.CanvasTexture(panel);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  const display = new THREE.MeshBasicMaterial({ map: texture, transparent: true, fog: false });
  const board = new THREE.Mesh(new THREE.PlaneGeometry(10.85, 2.17), display);
  board.rotation.y = Math.PI / 2;
  board.position.set(0.49, 8.48, 0);
  group.add(board);

  const signal = new THREE.MeshBasicMaterial({ transparent: true, fog: false });
  const lamp = new THREE.BoxGeometry(0.14, 0.17, 1.3);
  const lens = new THREE.CylinderGeometry(0.13, 0.13, 0.08, 16).rotateZ(Math.PI / 2);
  for (const z of [-3.6, 0, 3.6]) {
    const bar = new THREE.Mesh(lamp, signal);
    bar.position.set(0.5, 7.05, z);
    const eye = new THREE.Mesh(lens, signal);
    eye.position.set(0.96, 6.42, z);
    group.add(bar, eye);
  }
  const paint = new THREE.MeshBasicMaterial({ transparent: true });
  const roadLines = new THREE.BufferGeometry();
  const chevrons: number[] = [];
  for (const side of [-1, 1]) {
    for (let i = 0; i < 5; i++) {
      const x = -7 + i * 2.7;
      const z = side * 3.4;
      chevrons.push(
        x,
        0.1,
        z,
        x + 0.52,
        0.1,
        z - side * 0.84,
        x + 0.84,
        0.1,
        z - side * 0.84,
        x + 0.84,
        0.1,
        z - side * 0.84,
        x + 0.32,
        0.1,
        z,
        x,
        0.1,
        z,
      );
    }
  }
  roadLines.setAttribute("position", new THREE.Float32BufferAttribute(chevrons, 3));
  paint.side = THREE.DoubleSide;
  group.add(new THREE.Mesh(roadLines, paint));
  const pad = new THREE.Mesh(new THREE.PlaneGeometry(0.26, 8.8).rotateX(-Math.PI / 2), signal);
  pad.position.y = 0.12;
  group.add(pad);

  let previous = "";
  function update(paid: boolean, language: string) {
    const hu = language === "hu";
    const key = language + paid;
    if (previous === key) return;
    previous = key;
    const colour = paid ? "#69f4a1" : "#ffcf72";
    signal.color.set(colour);
    ctx.fillStyle = "#101216";
    ctx.fillRect(0, 0, 1280, 256);
    ctx.lineWidth = 7;
    ctx.strokeStyle = colour;
    ctx.lineJoin = "round";
    ctx.beginPath();
    ctx.arc(123, 128, 79, 0, Math.PI * 2);
    ctx.stroke();
    if (paid) {
      ctx.lineWidth = 18;
      ctx.lineCap = "round";
      ctx.beginPath();
      ctx.moveTo(81, 126);
      ctx.lineTo(112, 155);
      ctx.lineTo(163, 98);
      ctx.stroke();
    } else {
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillStyle = colour;
      ctx.font = "bold 120px system-ui, sans-serif";
      ctx.fillText("€", 123, 124);
    }
    const label = paid ? (hu ? "Fizetve" : "Paid") : hu ? "Híddíj" : "Bridge toll";
    ctx.fillStyle = paid ? colour : "#fff";
    ctx.font = "650 131px system-ui, sans-serif";
    ctx.textBaseline = "middle";
    ctx.textAlign = "left";
    ctx.fillText(label, 248, 119, 630);
    ctx.font = "bold 156px system-ui, sans-serif";
    ctx.textAlign = "right";
    ctx.fillStyle = colour;
    ctx.fillText("€" + BRIDGE_TOLL, 1220, 119);
    texture.needsUpdate = true;
  }
  paint.color.copy(palette.line);
  return {
    group,
    update,
    setPalette(next: ScenePalette) {
      paint.color.copy(next.line);
    },
    setStrength(s: number) {
      signal.opacity = display.opacity = s;
      paint.opacity = s * 0.56;
    },
    dispose() {
      texture.dispose();
      display.dispose();
      signal.dispose();
      paint.dispose();
    },
  };
}
