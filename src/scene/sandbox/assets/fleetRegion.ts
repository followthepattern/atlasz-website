import * as THREE from "three";

// Shared by the regional relief, the camera and the satellite trajectories.
export const mapOrigin = new THREE.Vector3(-85, 440, 0);
export const mapYaw = 1.395;
export const mapScale = 5.9;

// Coordinates are metres across and along the high-altitude shot. Streets,
// buildings, and road centre lines share a local frame in each city.
export type Point = [number, number];
type City = {
  centre: Point;
  angle: number;
  district: "towers" | "industrial" | "oldTown" | "suburbs";
  before: Point[];
  after: Point[];
  relay: Point;
  speed: number;
};

export const cities: City[] = [
  {
    centre: [-515, -420],
    angle: -0.48,
    district: "towers",
    before: [
      [-3800, -1850],
      [-2400, -1250],
      [-1380, -565],
      [-978, -335],
      [-835, -291],
    ],
    after: [
      [-220, -623],
      [-290, -1050],
      [-960, -1950],
      [-1180, -3320],
    ],
    relay: [-190, -188],
    speed: 28,
  },
  {
    centre: [-465, 355],
    angle: 0.56,
    district: "suburbs",
    before: [
      [-420, 3240],
      [-265, 1920],
      [-135, 1040],
      [-225, 620],
    ],
    after: [
      [-825, 183],
      [-1180, 245],
      [-2600, 610],
      [-3800, 880],
    ],
    relay: [-160, 174],
    speed: 24,
  },
  {
    centre: [525, -550],
    angle: 0.82,
    district: "oldTown",
    before: [
      [3800, -900],
      [2680, -675],
      [1410, -495],
      [1000, -340],
      [807, -312],
    ],
    after: [
      [236, -985],
      [540, -1490],
      [900, -2180],
      [1250, -3430],
    ],
    relay: [250, -238],
    speed: 25,
  },
  {
    centre: [485, 337],
    angle: 1.26,
    district: "industrial",
    before: [
      [360, 3420],
      [62, 1900],
      [350, 1020],
      [551, 665],
    ],
    after: [
      [530, 22],
      [860, 40],
      [1540, 400],
      [2550, 650],
      [3800, 960],
    ],
    relay: [160, 212],
    speed: 32,
  },
];

export function world([u, v]: Point) {
  return new THREE.Vector3(-100 + 0.26 * u + 0.966 * v, 0, 0.26 * v - 0.966 * u);
}

export function street(city: City, along: number, across: number): Point {
  const c = Math.cos(city.angle),
    s = Math.sin(city.angle);
  return [city.centre[0] + along * c - across * s, city.centre[1] + along * s + across * c];
}

export function highway(city: City) {
  // Follow the avenue in the direction of the incoming road.
  const [u, v] = city.before[city.before.length - 1];
  const sign = Math.sign(
    (city.centre[0] - u) * Math.cos(city.angle) + (city.centre[1] - v) * Math.sin(city.angle),
  );
  return [...city.before, ...[-255, -165, 0, 165, 255].map((t) => street(city, sign * t, 0)), ...city.after];
}

// A shallow floodplain near the original bridge, with larger bends upstream.
export function riverBend(z: number) {
  return (
    THREE.MathUtils.smoothstep(Math.abs(z), 7, 62) * (4 * Math.sin(z * 0.13) + 2 * Math.cos(z * 0.32)) +
    THREE.MathUtils.smoothstep(Math.abs(z), 120, 640) * (74 * Math.sin(z * 0.007) + 32 * Math.sin(z * 0.013))
  );
}

export function riverWidth(z: number) {
  const d = Math.abs(z);
  const lake = THREE.MathUtils.smoothstep(d, 6, 40) * (1 - THREE.MathUtils.smoothstep(d, 66, 122));
  return (
    13.5 +
    lake * (17 + 2 * Math.sin(z * 0.2) + 1.5 * Math.cos(z * 0.42)) +
    THREE.MathUtils.smoothstep(d, 100, 520) * (17 + 7 * Math.cos(z * 0.015))
  );
}
