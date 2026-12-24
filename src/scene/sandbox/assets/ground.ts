import * as THREE from "three";
import { edgeMaterial } from "../../materials";
import type { ScenePalette } from "../../palette";
import { cities, riverBend, riverWidth, world } from "./fleetRegion";

/* A flat working corridor opens into rolling, faceted terrain. The mesh and
 * its topographic contours reach beyond the altitude fog; the original grid
 * remains visible around the road, depot and forecourt. */

const SIZE = 2800;
const STEP = 12;

export type Ground = {
  object3D: THREE.Object3D;
  height(x: number, z: number): number;
  setAltitude(reveal: number): void;
  setPalette(palette: ScenePalette): void;
  dispose(): void;
};

export function proceduralGround(
  palette: ScenePalette,
  river: { position: THREE.Vector3; heading: number } = {
    position: new THREE.Vector3(-82.4913, 0, -3.69493), heading: -0.0582196,
  },
  regional = false,
): Ground {
  const material = edgeMaterial(palette, true);
  material.userData.kind = "grid";
  material.color.copy(palette.grid);
  material.opacity = palette.gridOpacity;

  const points: number[] = [];
  const half = SIZE / 2;
  for (let i = -half; i <= half; i += STEP) {
    points.push(-half, 0, i, half, 0, i);
    points.push(i, 0, -half, i, 0, half);
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(points, 3));

  const group = new THREE.Group();
  group.name = "sandbox-terrain";
  group.add(new THREE.LineSegments(geometry, material));

  // An unlit mesh gets its relief from restrained per-face tones and contours,
  // rather than lights that would change the site's technical-drawing style.
  const terrain = new THREE.BufferGeometry();
  const vertices: number[] = [];
  const tones: number[] = [];
  const contourPoints: number[] = [];
  const smooth = (v: number) => {
    const t = THREE.MathUtils.clamp(v, 0, 1);
    return t * t * (3 - 2 * t);
  };
  const riverX = (z: number) => river.position.x + (regional ? riverBend(z) : 0);
  const riverDistance = (x: number, z: number) => Math.abs(
    Math.cos(river.heading) * (x - riverX(z))
      - Math.sin(river.heading) * (z - river.position.z),
  );
  const centres = regional ? cities.map(city => world(city.centre)) : [];
  function height(x: number, z: number) {
    const shoulder = smooth((Math.abs(z) - 52) / 65);
    // At a bend, even a coarse triangle must leave room for both banks.
    const bank = regional ? 38 + 38 * smooth((Math.abs(z) - 350) / 350)
      + 140 * smooth((Math.abs(z) - half) / 1200) : 38;
    const river = smooth((riverDistance(x, z) - bank) / 65);
    const rolling = 57 + 30 * Math.sin(x * 0.009 + z * 0.005)
      + 23 * Math.cos(z * 0.013 - x * 0.003)
      + 14 * Math.sin(x * 0.021 + z * 0.017);
    let relief = shoulder * river * rolling;
    if (regional) {
      // Cities sit on level terraces, separated by the river and hill country.
      const ridge = Math.sin(x * 0.006 + 1.65 * Math.cos(z * 0.004)) * Math.cos(z * 0.009 - x * 0.002);
      relief += smooth((Math.abs(z) - 350) / 460) * river * (135 * ridge * ridge + 32);
      for (const centre of centres) {
        const d = (x - centre.x) ** 2 + (z - centre.z) ** 2;
        if (d < 335 ** 2) relief = THREE.MathUtils.lerp(28, relief, smooth((Math.sqrt(d) - 220) / 115));
      }
    }
    return relief;
  }
  const triangle = (a: THREE.Vector3, b: THREE.Vector3, c: THREE.Vector3) => {
    const normal = new THREE.Vector3().subVectors(b, a)
      .cross(new THREE.Vector3().subVectors(c, a)).normalize();
    if (normal.y < 0) normal.negate();
    const tone = THREE.MathUtils.clamp(0.35 + normal.x * 0.3 + normal.z * 0.22
      + (a.y + b.y + c.y) / 1100, 0.08, 0.75);
    for (const p of [a, b, c]) {
      vertices.push(p.x, p.y, p.z);
      tones.push(tone);
    }
    // Intersect each triangle with horizontal levels, so contours sit exactly
    // on the faceted surface instead of floating over interpolated hills.
    const low = Math.max(0, Math.min(a.y, b.y, c.y));
    const high = Math.max(a.y, b.y, c.y);
    for (let level = 18 * (Math.floor(low / 18) + 1); level <= high; level += 18) {
      const crossings: THREE.Vector3[] = [];
      for (const [p, q] of [[a, b], [b, c], [c, a]]) {
        if ((p.y < level) !== (q.y < level)) {
          crossings.push(p.clone().lerp(q, (level - p.y) / (q.y - p.y)));
        }
      }
      if (crossings.length === 2) {
        for (const p of crossings) contourPoints.push(p.x, p.y + 0.12, p.z);
      }
    }
  };
  // Append the distant hills and riverbed last so they can fade in together
  // and leave the existing bridge channel open at road level.
  const extent = regional ? 36 : 0;
  const columns = 88 + 2 * extent;
  const rows = 42 + extent;
  const outer = (i: number) => half + i * (32 + 3 * i);
  const distant: THREE.Vector3[] = [];
  for (const sign of [-1, 1]) {
    function rowAt(j: number) {
      const z = sign * (j > 42 ? outer(j - 42) : 52 + j * (half - 52) / 42);
      return Array.from({ length: columns + 1 }, (_, col) => {
        const i = col - extent;
        const x = i < 0 ? -outer(-i) : i > 88 ? outer(i - 88) : -half + i * SIZE / 88;
        return new THREE.Vector3(x, height(x, z), z);
      });
    }
    let current = rowAt(0);
    // At altitude carry the hillside across the depot apron to either
    // side of the main road. Keep the original open grid on the descent.
    if (regional) {
      const shoulder = current.map(p => new THREE.Vector3(p.x, -0.5, sign * 12));
      for (let i = 0; i < columns; i += 1) {
        distant.push(shoulder[i], shoulder[i + 1], current[i + 1], current[i]);
      }
    }
    for (let row = 0; row < rows; row += 1) {
      const next = rowAt(row + 1);
      for (let col = 0; col < columns; col += 1) {
        const a = current[col], b = current[col + 1];
        const c = next[col + 1], d = next[col];
        const outside = row >= 42 || col < extent || col >= extent + 88;
        if (outside || [a, b, c, d].some(p => riverDistance(p.x, p.z) < 38)) {
          if (regional) distant.push(a, b, c, d);
        } else {
          triangle(a, b, d);
          triangle(b, c, d);
        }
      }
      current = next;
    }
  }
  const nearVertices = vertices.length / 3;
  const nearContours = contourPoints.length / 3;
  for (let i = 0; i < distant.length; i += 4) {
    const a = distant[i], b = distant[i + 1], c = distant[i + 2], d = distant[i + 3];
    triangle(a, b, d);
    triangle(b, c, d);
  }
  terrain.setAttribute("position", new THREE.Float32BufferAttribute(vertices, 3));
  const colors = new Float32Array(vertices.length);
  terrain.setAttribute("color", new THREE.BufferAttribute(colors, 3));
  const landMaterial = new THREE.MeshBasicMaterial({
    vertexColors: true, side: THREE.DoubleSide,
    polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1,
  });
  const distantMaterial = landMaterial.clone();
  distantMaterial.transparent = true;
  distantMaterial.forceSinglePass = true;
  distantMaterial.visible = false;
  terrain.addGroup(0, nearVertices, 0);
  if (regional) terrain.addGroup(nearVertices, vertices.length / 3 - nearVertices, 1);
  const contours = new THREE.BufferGeometry();
  contours.setAttribute("position", new THREE.Float32BufferAttribute(contourPoints, 3));
  const contourMaterial = edgeMaterial(palette, true);
  const contourLines = new THREE.LineSegments(contours, contourMaterial);
  contourLines.renderOrder = 2;
  group.add(new THREE.Mesh(terrain, [landMaterial, distantMaterial]), contourLines);
  const water = new THREE.MeshBasicMaterial({ transparent: true, side: THREE.DoubleSide });
  const banks = edgeMaterial(palette, true);
  if (regional) {
    const ribbon: number[] = [];
    const shores: number[] = [];
    for (let z = -6000; z < 6000; z += 12) {
      const bank = (v: number, side: number) => {
        const x = riverX(v) + side * riverWidth(v);
        return [x, height(x, v) + (Math.abs(v) < 52 ? -0.15 : 4), v];
      };
      const a = bank(z, -1), b = bank(z, 1);
      const c = bank(z + 12, -1), d = bank(z + 12, 1);
      ribbon.push(...a, ...b, ...c, ...c, ...b, ...d);
      shores.push(...a, ...c, ...b, ...d);
    }
    const mesh = new THREE.BufferGeometry();
    mesh.setAttribute("position", new THREE.Float32BufferAttribute(ribbon, 3));
    const lines = new THREE.BufferGeometry();
    lines.setAttribute("position", new THREE.Float32BufferAttribute(shores, 3));
    group.add(new THREE.Mesh(mesh, water), new THREE.LineSegments(lines, banks));
    water.visible = banks.visible = false;
  }
  let gridOpacity = palette.gridOpacity;
  const tintTerrain = (next: ScenePalette) => {
    gridOpacity = next.gridOpacity;
    water.color.copy(next.fog);
    banks.color.copy(next.lineDim);
    const tint = new THREE.Color();
    for (let i = 0; i < tones.length; i += 1) {
      tint.copy(next.fog).lerp(next.lineDim, 0.06 + tones[i] * 0.19);
      tint.toArray(colors, i * 3);
    }
    terrain.getAttribute("color").needsUpdate = true;
    contourMaterial.color.copy(next.grid);
    contourMaterial.opacity = next.gridOpacity * 0.72;
  };
  tintTerrain(palette);

  return {
    object3D: group,
    height,
    setAltitude(reveal) {
      const aerial = reveal > 0.001;
      distantMaterial.visible = aerial;
      distantMaterial.opacity = reveal;
      contours.setDrawRange(0, aerial ? Infinity : nearContours);
      water.visible = banks.visible = aerial;
      water.opacity = reveal;
      banks.opacity = reveal * 0.64;
      material.opacity = gridOpacity * (1 - 0.86 * reveal);
    },

    setPalette(next) {
      material.color.copy(next.grid);
      material.opacity = next.gridOpacity;
      tintTerrain(next);
    },

    dispose() {
      geometry.dispose();
      material.dispose();
      terrain.dispose();
      landMaterial.dispose();
      distantMaterial.dispose();
      contours.dispose();
      contourMaterial.dispose();
      water.dispose();
      banks.dispose();
      for (const child of group.children) {
        if (child instanceof THREE.Mesh || child instanceof THREE.LineSegments) {
          if (child.material === water || child.material === banks) child.geometry.dispose();
        }
      }
      group.clear();
    },
  };
}
