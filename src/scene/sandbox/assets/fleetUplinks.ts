import * as THREE from "three";
import type { ScenePalette } from "../../palette";
import { lineSegments } from "../../materials";
import { satellite } from "./uplink";
import { cities, highway, mapOrigin, mapScale, mapYaw, world, type Point } from "./fleetRegion";
import { createFleetCities } from "./fleetCities";

export function createFleetUplinks(palette: ScenePalette, height: (x: number, z: number) => number) {
  const group = new THREE.Group();
  const surface = new THREE.MeshBasicMaterial({ transparent: true, side: THREE.DoubleSide });
  const verge = new THREE.LineBasicMaterial({ transparent: true });
  const casing = new THREE.MeshBasicMaterial({ transparent: true, fog: false });
  const bright = new THREE.MeshBasicMaterial({ transparent: true, fog: false });
  const edge = new THREE.LineBasicMaterial({ transparent: true, fog: false });
  const panelLines = new THREE.LineBasicMaterial({ transparent: true, fog: false });
  const packet = new THREE.OctahedronGeometry(5);
  const trailer = new THREE.BoxGeometry(31, 7, 8.5);
  const cargo = new THREE.BoxGeometry(19, 7, 8.5);
  const cab = new THREE.BoxGeometry(7, 6, 8);
  const glass = new THREE.BoxGeometry(3, 1, 6.6);
  const van = new THREE.BoxGeometry(15, 5, 7);
  function vehicle(kind: number) {
    const truck = new THREE.Group();
    const length = kind === 0 ? 31 : kind === 1 ? 19 : 15;
    const windscreen = new THREE.Mesh(glass, casing);
    if (kind === 2) {
      truck.add(new THREE.Mesh(van, bright));
      windscreen.position.set(4, 2.6, 0);
    } else {
      const tractor = new THREE.Mesh(cab, bright);
      tractor.position.x = length / 2 + (kind === 0 ? 6 : 4.5);
      truck.add(new THREE.Mesh(kind === 0 ? trailer : cargo, bright), tractor);
      windscreen.position.set(tractor.position.x + 1, 3.2, 0);
    }
    truck.add(windscreen);
    truck.renderOrder = 5;
    truck.rotation.order = "YXZ";
    return truck;
  }

  // At this altitude, a few panel seams distinguish the satellites from
  // the trucks even when both are almost vertical in the frame.
  const cells: number[] = [];
  for (const sign of [-1, 1]) {
    for (const x of [8, 13]) cells.push(sign * x, 0.22, -2.6, sign * x, 0.22, 2.6);
    cells.push(sign * 3, 0.22, 0, sign * 18, 0.22, 0);
  }
  const links: THREE.LineBasicMaterial[] = [];
  const direction = new THREE.Vector3();
  const origin = new THREE.Vector3();

  const roadSamples: THREE.Vector3[][] = [];
  // Continue the main road beyond the ends of the original truck journey.
  // Only the zoomed-out view sees this far along the straight verges.
  const extensions: number[] = [];
  for (const [end, horizon] of [
    [-1650, -4400],
    [1890, 4400],
  ]) {
    for (const z of [-4.8, 4.8]) extensions.push(end, 0.06, z, horizon, 0.06, z);
  }
  group.add(lineSegments(extensions, verge));

  function buildRoad(road: Point[]) {
    const curve = new THREE.CatmullRomCurve3(road.map(world));
    const points = curve.getSpacedPoints(Math.ceil(curve.getLength() / 8));
    // Sample the same relief as the landscape. The small clearance bridges
    // the facets in the terrain mesh and keeps both shoulders visible.
    for (const p of points) p.y = height(p.x, p.z) + 10;
    roadSamples.push(points);
    const path = new THREE.CatmullRomCurve3(points);
    path.arcLengthDivisions = points.length - 1;
    const strip: THREE.Vector3[] = [];
    const lines: THREE.Vector3[] = [];
    const indices: number[] = [];
    points.forEach((p, i) => {
      path.getTangent(i / (points.length - 1), direction);
      const side = new THREE.Vector3(-direction.z, 0, direction.x).normalize().multiplyScalar(11);
      const n = strip.length;
      strip.push(p.clone().add(side), p.clone().sub(side));
      if (!i) return;
      indices.push(n - 2, n - 1, n, n - 1, n + 1, n);
      lines.push(strip[n - 2], strip[n], strip[n - 1], strip[n + 1]);
      if (i % 3 === 0) lines.push(points[i - 1], p);
    });
    const geometry = new THREE.BufferGeometry().setFromPoints(strip);
    geometry.setIndex(indices);
    const asphalt = new THREE.Mesh(geometry, surface);
    asphalt.renderOrder = 3;
    const markings = new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints(lines), verge);
    markings.renderOrder = 4;
    group.add(asphalt, markings);
    return path;
  }

  const satellites = new THREE.Group();
  // Keep the receivers in front of both terrain layers during the climb.
  const targets = [
    [-200, -115, -0.48],
    [-312, 208, 0.37],
    [240, -81, 0.45],
    [82, 288, -0.52],
  ];
  const routes = cities.map((city, index) => {
    const { relay, speed } = city;
    const path = buildRoad(highway(city));
    const length = path.getLength();
    const unit = satellite(casing, bright, edge);
    unit.add(lineSegments(cells, panelLines));
    unit.position.copy(world(relay));
    unit.position.y = 385;
    unit.rotation.set(0.24, index % 2 ? 0.77 : -0.35, -0.18);

    unit.renderOrder = 21;
    satellites.add(unit);
    const [east, south, yaw] = targets[index];
    const high = new THREE.Vector3(east * mapScale, 680, south * mapScale)
      .applyAxisAngle(new THREE.Vector3(0, 1, 0), mapYaw)
      .add(mapOrigin);

    // Recycle vehicles past the edge of the shot, keeping data attached to
    // the moving trailer. Packets travel up to the receiver in world space.
    const count = Math.round(length / 315);
    const spacing = length / count;
    const vehicles = Array.from({ length: count }, (_, i) => {
      const truck = vehicle((index + i) % 3);
      const link = new THREE.LineBasicMaterial({ transparent: true, depthWrite: false, fog: false });
      links.push(link);
      const geometry = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), unit.position]);
      const beam = new THREE.Line(geometry, link);
      beam.frustumCulled = false;
      beam.renderOrder = 6;
      const packets = [new THREE.Mesh(packet, bright), new THREE.Mesh(packet, bright)];
      group.add(truck, beam, ...packets);
      return { truck, beam, packets, start: (i + index * 0.21) * spacing };
    });
    return {
      path,
      length,
      unit,
      speed,
      vehicles,
      relay: unit.position.clone(),
      high,
      yaw,
      startYaw: unit.rotation.y,
    };
  });

  const region = createFleetCities(palette, height, roadSamples);
  group.add(region.group);

  function setPalette(next: ScenePalette) {
    surface.color.copy(next.fog);
    verge.color.copy(next.line);
    casing.color.copy(next.fill);
    panelLines.color.copy(next.fog);
    bright.color.copy(next.line);
    edge.color.copy(next.line);
    for (const link of links) link.color.copy(next.line);
  }
  setPalette(palette);
  return {
    group,
    receivers: satellites,
    satellites: routes.map(({ unit }) => unit),
    setPalette(next: ScenePalette) {
      setPalette(next);
      region.setPalette(next);
    },
    update(time: number, strength: number, regional: number, wide: number, satelliteScale: number) {
      satellites.visible = strength > 0.001;
      group.visible = satellites.visible && wide < 1;
      if (!satellites.visible) return;
      region.setStrength(strength);
      panelLines.opacity = 0.85 * strength;
      surface.opacity = 0.85 * strength;
      verge.opacity = 0.48 * strength;
      casing.opacity = bright.opacity = edge.opacity = strength;
      for (const { path, length, unit, speed, vehicles, relay, high, yaw, startYaw } of routes) {
        unit.position.lerpVectors(relay, high, wide);
        unit.rotation.y = THREE.MathUtils.lerp(startYaw, mapYaw + yaw, wide);
        unit.scale.setScalar(THREE.MathUtils.lerp(1.85 + regional * 1.35, satelliteScale, wide));
        if (!group.visible) continue;
        for (const { truck, beam, packets, start } of vehicles) {
          const t = ((start + time * speed) % length) / length;
          path.getPointAt(t, truck.position);
          path.getTangentAt(t, direction);
          truck.scale.setScalar(1 + 0.98 * regional);
          truck.position.y += 4 * truck.scale.x;
          truck.rotation.set(0, Math.atan2(-direction.z, direction.x), Math.asin(direction.y));
          origin.copy(truck.position);
          origin.y += 4 * truck.scale.x;
          const distance = Math.hypot(relay.x - origin.x, relay.z - origin.z);
          const signal = 1 - THREE.MathUtils.smoothstep(distance, 350 + regional * 165, 490 + regional * 170);
          beam.visible = signal > 0;
          beam.material.opacity = strength * signal * 0.67 * (1 - wide);
          const position = beam.geometry.getAttribute("position");
          position.setXYZ(0, origin.x, origin.y, origin.z);
          position.setXYZ(1, unit.position.x, unit.position.y, unit.position.z);
          position.needsUpdate = true;
          for (let i = 0; i < packets.length; i++) {
            const dot = packets[i];
            dot.visible = beam.visible;
            if (!dot.visible) continue;
            const phase = (time / 2.4 + i / packets.length + start / length) % 1;
            dot.position.lerpVectors(origin, unit.position, phase);
            dot.scale.setScalar(signal * (1 - wide) * Math.min(1, Math.sin(Math.PI * phase) * 4));
          }
        }
      }
    },
  };
}
