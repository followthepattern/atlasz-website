import * as THREE from "three";
import type { ScenePalette } from "../../palette";
import { cities, street, world, type Point } from "./fleetRegion";

type Height = (x: number, z: number) => number;

// Batch all the stationary architecture. Face tones and roof lines give the
// cities depth without introducing lights into the technical drawing.
export function createFleetCities(palette: ScenePalette, height: Height, roads: THREE.Vector3[][]) {
  const group = new THREE.Group();
  const vertices: number[] = [];
  const tones: number[] = [];
  const outlines: number[] = [];
  const streets: number[] = [];
  let seed = 391;
  function random() {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  }

  type Corner = [number, number, number];
  function face(a: Corner, b: Corner, c: Corner, d: Corner, tone: number) {
    vertices.push(...a, ...b, ...c, ...c, ...d, ...a);
    for (let i = 0; i < 6; i++) tones.push(tone);
  }

  const roadSamples = roads.flatMap((path) => path.filter((_, i) => i % 2 === 0));
  const nearRoad = (x: number, z: number, gap: number) =>
    roadSamples.some((p) => (p.x - x) ** 2 + (p.z - z) ** 2 < gap ** 2);

  for (const city of cities) {
    function at(u: number, v: number, h: number): Corner {
      const p = world(street(city, u, v));
      return [p.x, 28 + h, p.z];
    }
    function block(u: number, v: number, w: number, d: number, h: number, base = 0) {
      const x = w / 2,
        z = d / 2;
      const footprint: Point[] = [
        [u - x, v - z],
        [u + x, v - z],
        [u + x, v + z],
        [u - x, v + z],
      ];
      const roof = footprint.map(([a, b]) => at(a, b, base + h));
      const floor = footprint.map(([a, b]) => at(a, b, base));
      const tint = random() * 0.08;
      for (let i = 0; i < 4; i++) {
        const j = (i + 1) % 4;
        face(floor[i], floor[j], roof[j], roof[i], (i % 2 ? 0.07 : 0.15) + tint);
        outlines.push(...roof[i], ...roof[j]);
        if (h > 40) outlines.push(...floor[i], ...roof[i]);
      }
      face(roof[0], roof[1], roof[2], roof[3], 0.29 + tint);
    }
    const industrial = city.district === "industrial";
    const towers = city.district === "towers";
    const oldTown = city.district === "oldTown";
    const cell = industrial ? 70 : oldTown ? 36 : 48;
    const count = industrial ? 2 : oldTown ? 4 : 3;

    // Leave the central avenue open for the animated arterial road.
    for (let i = -count; i <= count; i++) {
      const pos = i * cell;
      const limit = Math.sqrt((174 + random() * 35) ** 2 - pos ** 2);
      if (i) streets.push(...at(-limit, pos, 1), ...at(limit, pos, 1));
      streets.push(...at(pos, -limit, 1), ...at(pos, limit, 1));
    }
    for (let i = -count; i < count; i++) {
      for (let j = -count; j < count; j++) {
        const u = (i + 0.5) * cell,
          v = (j + 0.5) * cell + (j === 0 ? 5 : j === -1 ? -5 : 0);
        const radius = Math.hypot(u, v);
        if (radius > 163 || (radius > 86 && random() < 0.3)) continue;
        const side = Math.sign(v);
        if (industrial) {
          // Distribution sheds, skylights, and loading docks.
          const h = 17 + random() * 12;
          block(u, v, 57, 38, h);
          for (let k = -1; k <= 1; k++) block(u + 14 * k, v, 5, 28, 2, h);
          for (let k = -2; k <= 2; k++) block(u + 10 * k, v + side * 23, 6, 8, 7);
        } else if (towers) {
          const h = 12 + (1 - radius / 178) * (34 + random() * 168);
          block(u, v, 23 + random() * 12, 18 + random() * 10, h);
          block(u, v, 19, 17, 9, h);
          if (h > 85) block(u, v, 3, 3, 23, h + 9);
        } else if (oldTown) {
          // A dense centre with a church spire and pitched rooftops.
          if (i === -1 && j === 1) {
            block(u, v, 21, 28, 38);
            block(u, v, 13, 13, 71, 38);
            block(u, v, 5, 5, 37, 109);
          } else {
            const h = 13 + random() * 22;
            block(u, v, 23, 16, h);
            const left = at(u - 11.5, v, h + 8),
              right = at(u + 11.5, v, h + 8);
            for (const slope of [-8, 8]) {
              face(
                left,
                right,
                at(u + 11.5, v + slope, h),
                at(u - 11.5, v + slope, h),
                slope > 0 ? 0.4 : 0.15,
              );
            }
          }
        } else {
          // Low-rise blocks around a few taller residential buildings.
          if (i === 0 && j === -1) block(u, v, 26, 25, 65);
          else for (const offset of [-10, 10]) block(u + offset, v, 14, 24, 10 + random() * 15);
        }
      }
    }

    // Smaller streets fan out on the edges, with an irregular fringe of
    // low buildings whose foundations follow the slopes.
    for (let k = 0; k < 8; k++) {
      const angle = (k * Math.PI) / 4 + random() * 0.44;
      const du = Math.cos(angle),
        dv = Math.sin(angle);
      const n = 2 + Math.floor(random() * 4);
      const bend = random() - 0.5;
      let previous: Corner | undefined;
      for (let r = 0; r < n; r++) {
        const radius = 145 + r * 26;
        const u = radius * du - r * r * bend * dv * 4;
        const v = radius * dv + r * r * bend * du * 4;
        const { x, z } = world(street(city, u, v));
        const y = height(x, z);
        if (nearRoad(x, z, 38) || Math.abs(z) < 70 || y < 8) break;
        const current: Corner = [x, y + 3, z];
        if (previous) streets.push(...previous, ...current);
        previous = current;
        if (r === 0) continue;
        for (const side of [-1, 1]) {
          if (random() < 0.22) continue;
          const a = u - side * dv * 16,
            b = v + side * du * 16;
          const point = world(street(city, a, b));
          block(
            a,
            b,
            10 + random() * 11,
            11 + random() * 7,
            16 + random() * 18,
            height(point.x, point.z) - 34,
          );
        }
      }
    }
  }

  // Group trees in groves along the ridges. Roads and developed land stay open.
  const centres = cities.map((city) => world(city.centre));
  for (let i = 0; i < 126; i++) {
    const x = random() * 2350 - 1275,
      z = random() * 2840 - 1420;
    for (let j = 0; j < 24; j++) {
      const a = x + (random() - 0.5) * 190,
        b = z + (random() - 0.5) * 148;
      const y = height(a, b);
      if (y < 30 || centres.some((p) => (p.x - a) ** 2 + (p.z - b) ** 2 < 222 ** 2)) continue;
      if (nearRoad(a, b, 25)) continue;
      const r = 6 + random() * 9;
      const tip: Corner = [a, y + 2.7 * r, b];
      const base = y - 4;
      const left: Corner = [a - r, base, b],
        right: Corner = [a + r, base, b];
      const near: Corner = [a, base, b + r],
        far: Corner = [a, base, b - r];
      vertices.push(
        ...tip,
        ...left,
        ...near,
        ...tip,
        ...near,
        ...right,
        ...tip,
        ...right,
        ...far,
        ...tip,
        ...far,
        ...left,
      );
      for (const t of [0.025, 0.055, 0.16, 0.075]) tones.push(t, t, t);
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(vertices, 3));
  const colors = new THREE.Float32BufferAttribute(new Float32Array(vertices.length), 3);
  geometry.setAttribute("color", colors);
  const solid = new THREE.MeshBasicMaterial({
    vertexColors: true,
    transparent: true,
    side: THREE.DoubleSide,
    polygonOffset: true,
    polygonOffsetFactor: 1,
    polygonOffsetUnits: 1,
  });
  const roof = new THREE.LineBasicMaterial({ transparent: true });
  const lanes = new THREE.LineBasicMaterial({ transparent: true });
  function lines(points: number[], material: THREE.LineBasicMaterial) {
    const shape = new THREE.BufferGeometry();
    shape.setAttribute("position", new THREE.Float32BufferAttribute(points, 3));
    const mesh = new THREE.LineSegments(shape, material);
    mesh.renderOrder = 2;
    group.add(mesh);
  }
  group.add(new THREE.Mesh(geometry, solid));
  lines(outlines, roof);
  lines(streets, lanes);

  function setPalette(next: ScenePalette) {
    const color = new THREE.Color();
    tones.forEach((tone, index) => {
      color.copy(next.fog).lerp(next.lineDim, tone * 1.6);
      colors.setXYZ(index, color.r, color.g, color.b);
    });
    colors.needsUpdate = true;
    roof.color.copy(next.line);
    lanes.color.copy(next.fog);
  }
  setPalette(palette);
  return {
    group,
    setPalette,
    setStrength(amount: number) {
      group.visible = amount > 0.001;
      solid.opacity = amount;
      roof.opacity = amount * 0.42;
      lanes.opacity = amount * 0.6;
    },
  };
}
