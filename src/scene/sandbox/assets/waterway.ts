import * as THREE from "three";
import { edgeMaterial, lineSegments } from "../../materials";
import type { ScenePalette } from "../../palette";
import { riverBend, riverWidth } from "./fleetRegion";

const WATER = -2.4;

// The lake narrows under the truss. Both the close and aerial meshes sample
// the same shore so that the river doesn't change course as the camera rises.
export function createWaterway(palette: ScenePalette) {
  const group = new THREE.Group();
  const surface: number[] = [],
    banks: number[] = [],
    outline: number[] = [];
  const waves: number[] = [],
    glints: number[] = [];
  const low = new THREE.MeshBasicMaterial({ side: THREE.DoubleSide, transparent: true, vertexColors: true });
  const high = new THREE.MeshBasicMaterial({ side: THREE.DoubleSide, transparent: true });
  const reeds: number[] = [],
    tones: number[] = [];
  const shore = edgeMaterial(palette, true);
  const ripple = edgeMaterial(palette, true);
  const light = edgeMaterial(palette);
  const tint = (p: ScenePalette) => {
    low.color.copy(p.fog).lerp(p.lineDim, 0.17);
    high.color.copy(p.fill).lerp(p.lineDim, 0.19);
    shore.color.copy(p.lineDim);
    ripple.color.copy(p.lineDim);
    light.color.copy(p.line);
  };
  tint(palette);
  type P = [number, number, number];
  function bank(z: number, side: number, offset: number, height: number): P {
    return [riverBend(z) + side * (riverWidth(z) + offset), height, z];
  }
  function quad(target: number[], a: P, b: P, c: P, d: P) {
    target.push(...a, ...b, ...c, ...a, ...c, ...d);
  }
  let seed = 127;
  const random = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
  for (let z = -240; z < 240; z++) {
    const n = z + 1;
    // A deeper channel down the middle, lighter shallows and the shadow
    // cast by the bridge. Stage the falloff at the two edges of the deck.
    const across = [-1, -0.85, -0.46, 0, 0.46, 0.85, 1];
    function waterPoint(v: number, u: number): P {
      return [riverBend(v) + riverWidth(v) * u, WATER, v];
    }
    function shade(v: number, u: number) {
      const shade =
        (0.74 + 0.48 * u * u + 0.035 * Math.sin(v * 0.54 + u)) *
        (0.5 + 0.5 * THREE.MathUtils.smoothstep(Math.abs(v - 1.6), 5.7, 7.8));
      tones.push(shade * 0.91, shade, shade * 1.07);
    }
    for (let i = 1; i < across.length; i++) {
      const a = across[i - 1],
        b = across[i];
      quad(surface, waterPoint(z, a), waterPoint(z, b), waterPoint(n, b), waterPoint(n, a));
      shade(z, a);
      shade(z, b);
      shade(n, b);
      shade(z, a);
      shade(n, b);
      shade(n, a);
    }
    for (const s of [-1, 1]) {
      const a = bank(z, s, 0, WATER),
        b = bank(n, s, 0, WATER);
      const c = bank(n, s, 1.8, -0.4),
        d = bank(z, s, 1.8, -0.4);
      quad(banks, a, b, c, d);
      quad(banks, d, c, bank(n, s, 3, -0.05), bank(z, s, 3, -0.05));
      outline.push(...a, ...b, ...c, ...d);
      if (Math.abs(z) > 10 && Math.sin(z * 0.57 + s) + Math.sin(z * 0.25 - s) > 0.38) {
        // Tufts of reeds and irregular stones around the wider shallows.
        for (let i = 0; i < 8; i++) {
          const [x, y, v] = bank(z + random(), s, -0.7 * random(), WATER);
          reeds.push(x, y, v, x + random() * 0.34 - 0.17, y + 0.42 + random() * 1.14, v - 0.18);
        }
        const [x, y, v] = bank(z, s, -0.18, WATER);
        const r = 0.18 + random() * 0.51;
        const top: P = [x, y + r * 0.82, v];
        const rim: P[] = [
          [x - r, y, v],
          [x, y, v + r],
          [x + r, y, v],
          [x, y, v - r],
        ];
        for (let i = 0; i < 4; i++) banks.push(...top, ...rim[i], ...rim[(i + 1) % 4]);
        outline.push(...rim[0], ...top, ...top, ...rim[3]);
      }
      // Broken bands of reflected light following the contours of the shore.
      for (const depth of [0.7, 1.6, 3.8]) {
        if (Math.sin(z * 0.45 + depth * 3 + s) < -0.5) continue;
        outline.push(...bank(z, s, -depth, WATER + 0.03), ...bank(n, s, -depth, WATER + 0.03));
      }
    }
    const w = riverWidth(z);
    for (let i = 0; i < w * 0.3; i++) {
      const x = riverBend(z) + (random() - 0.5) * (2 * w - 3);
      const start = z + random();
      const l = 0.35 + random() * 2;
      const lines = random() > 0.9 ? glints : waves;
      lines.push(
        x,
        WATER + 0.04,
        start,
        x + 0.08,
        WATER + 0.04,
        start + l * 0.58,
        x + 0.08,
        WATER + 0.04,
        start + l * 0.58,
        x - 0.04,
        WATER + 0.04,
        start + l,
      );
    }
  }
  function mesh(v: number[], mat: THREE.Material) {
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.Float32BufferAttribute(v, 3));
    if (mat === low) geo.setAttribute("color", new THREE.Float32BufferAttribute(tones, 3));
    group.add(new THREE.Mesh(geo, mat));
  }
  mesh(surface, low);
  mesh(banks, high);
  const shimmer = lineSegments(glints, light);
  const current = lineSegments(waves, ripple);
  group.add(shimmer, current, lineSegments(outline, shore), lineSegments(reeds, shore));

  return {
    group,
    setPalette: tint,
    update(time: number) {
      current.position.z = 0.42 * Math.sin(time * 0.85);
      shimmer.position.z = 0.56 * Math.sin(time * 1.1 + 0.4);
      shimmer.position.x = 0.12 * Math.cos(time * 0.92);
    },
    setStrength(amount: number) {
      low.opacity = high.opacity = amount;
      shore.opacity = amount * 0.62;
      ripple.opacity = amount * 0.34;
      light.opacity = amount * 0.45;
    },
    dispose() {
      for (const m of [low, high, shore, ripple, light]) m.dispose();
    },
  };
}
