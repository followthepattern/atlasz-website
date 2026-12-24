import * as THREE from "three";
import type { ScenePalette } from "../../palette";
import { lineSegments } from "../../materials";
import { mapOrigin, mapYaw, mapScale as SCALE } from "./fleetRegion";
import roads from "./fleetRoutes.json";
import reliefUrl from "./centralEurope.webp";
import heightUrl from "./centralEurope.bin?url";

// Coordinates use the same Web Mercator grid as the elevation samples.
// This level compresses distance so the entire climb fits the camera rig.
const WIDTH = 3072,
  HEIGHT = 2304,
  STEP = 16;
const CX = 1550,
  CY = 1090;
const point = (x: number, y: number, up = 0) => new THREE.Vector3((x - CX) * SCALE, up, (y - CY) * SCALE);
const hubs: [number, number, string, string?, number?][] = [
  [1737, 1218, "Budapest"],
  [1490, 1123, "Vienna", "Bécs", -1],
  [1313, 861, "Prague", "Prága", -1],
  [1456, 1444, "Zagreb", "Zágráb"],
  [1817, 864, "Kraków", "Krakkó"],
  [1053, 1133, "Munich", "München", -1],
  [1558, 1130, "Bratislava", "Pozsony"],
  [1934, 1051, "Košice", "Kassa"],
  [1252, 723, "Dresden", "Drezda", -1],
  [1550, 714, "Wrocław"],
  [1321, 1410, "Ljubljana", undefined, -1],
  [1863, 1571, "Belgrade", "Belgrád"],
  [2148, 1314, "Cluj-Napoca", "Kolozsvár"],
  [790, 859, "Frankfurt", undefined, -1],
  [838, 1486, "Milan", "Milánó", -1],
  [1220, 506, "Berlin"],
  [1912, 550, "Warsaw", "Varsó"],
];

function terrain(bytes: Uint8Array) {
  const shape = new THREE.PlaneGeometry(WIDTH * SCALE, HEIGHT * SCALE, WIDTH / STEP, HEIGHT / STEP);
  const position = shape.getAttribute("position");
  // Elevation samples are 12 m apart vertically. Exaggerate the relief so
  // the change in perspective over the Alps is visible as the camera tilts.
  for (let i = 0; i < position.count; i++) position.setZ(i, bytes[i] * 0.65);
  shape.rotateX(-Math.PI / 2);
  shape.translate((WIDTH / 2 - CX) * SCALE, 0, (HEIGHT / 2 - CY) * SCALE);
  return shape;
}

function cityName() {
  const canvas = document.createElement("canvas");
  canvas.width = 384;
  canvas.height = 72;
  const ctx = canvas.getContext("2d")!;
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  const sprite = new THREE.Sprite(
    new THREE.SpriteMaterial({
      map: texture,
      transparent: true,
      depthTest: false,
      depthWrite: false,
      fog: false,
    }),
  );
  sprite.renderOrder = 12;
  function paint(name: string, side: number, palette: ScenePalette) {
    ctx.clearRect(0, 0, 384, 72);
    ctx.strokeStyle = "#" + palette.fog.getHexString();
    ctx.fillStyle = "#" + palette.line.getHexString();
    ctx.lineJoin = "round";
    ctx.font = "600 39px system-ui, sans-serif";
    ctx.textAlign = side === 1 ? "left" : "right";
    ctx.textBaseline = "middle";
    ctx.lineWidth = 8;
    const x = side === 1 ? 10 : 374;
    ctx.strokeText(name, x, 36);
    ctx.fillText(name, x, 36);
    texture.needsUpdate = true;
    sprite.center.set(side === 1 ? 0 : 1, 0.5);
  }
  return { sprite, paint, texture };
}

function buildEurope(
  palette: ScenePalette,
  texture: THREE.Texture,
  heights: Uint8Array,
  satellites: THREE.Group[],
) {
  const group = new THREE.Group();
  group.name = "Central Europe";
  group.rotation.y = mapYaw;
  group.position.copy(mapOrigin);
  group.renderOrder = 20;

  const landscape = terrain(heights);
  const elevation = landscape.getAttribute("position");
  function ground(x: number, y: number) {
    const cols = WIDTH / STEP + 1;
    const i = Math.floor(x / STEP) + cols * Math.floor(y / STEP);
    const dx = (x / STEP) % 1,
      dy = (y / STEP) % 1;
    const a = THREE.MathUtils.lerp(elevation.getY(i), elevation.getY(i + 1), dx);
    const b = THREE.MathUtils.lerp(elevation.getY(i + cols), elevation.getY(i + cols + 1), dx);
    return point(x, y, THREE.MathUtils.lerp(a, b, dy) + 12);
  }
  const land = new THREE.ShaderMaterial({
    uniforms: { relief: { value: texture }, amount: { value: 0 }, dark: { value: true } },
    transparent: true,
    depthWrite: false,
    depthTest: false,
    vertexShader: `
      varying vec2 tex;
      void main() {
        tex = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.);
      }
    `,
    fragmentShader: `
      varying vec2 tex;
      uniform sampler2D relief;
      uniform float amount;
      uniform bool dark;
      void main() {
        float h=texture2D(relief,tex).r;
        vec3 charcoal=vec3(.069,.072,.088)+h*vec3(.61,.63,.66);
        vec3 paper=vec3(1.)-h*vec3(.55,.53,.49);
        // Distant ridges emerge before the ground beneath the truck.
        float radius = length((tex-vec2(.505,.527))*vec2(4.,3.));
        float fade = amount + (min(radius,1.)-.45)*amount*(1.-amount);
        gl_FragColor=vec4(dark ? charcoal : paper, fade);
      }
    `,
  });
  group.add(new THREE.Mesh(landscape, land));

  const routeMaterial = new THREE.LineBasicMaterial({
    transparent: true,
    depthTest: false,
    depthWrite: false,
    fog: false,
  });
  const routeLines: number[] = [];
  const vehicles: {
    path: THREE.CatmullRomCurve3;
    length: number;
    start: number;
    speed: number;
    position: THREE.Vector3;
  }[] = [];
  roads.forEach((road, index) => {
    const points = [];
    for (let i = 0; i < road.length; i += 2) points.push(ground(road[i], road[i + 1]));
    const path = new THREE.CatmullRomCurve3(points);
    const length = path.getLength();
    const samples = path.getSpacedPoints(Math.ceil(length / 20));
    for (let i = 1; i < samples.length; i++)
      routeLines.push(...samples[i - 1].toArray(), ...samples[i].toArray());
    const count = Math.ceil(length / 1340);
    for (let i = 0; i < count; i++)
      vehicles.push({
        path,
        length,
        start: (i + index * 0.37) / count,
        speed: (32 + (index % 4) * 6) * (index % 2 ? 1 : -1),
        position: new THREE.Vector3(),
      });
  });
  group.add(lineSegments(routeLines, routeMaterial));

  const disc = new THREE.CircleGeometry(1, 24).rotateX(-Math.PI / 2);
  function dots(count: number, order: number) {
    const material = new THREE.MeshBasicMaterial({
      transparent: true,
      depthTest: false,
      depthWrite: false,
      fog: false,
    });
    const mesh = new THREE.InstancedMesh(disc, material, count);
    mesh.frustumCulled = false;
    mesh.renderOrder = order;
    group.add(mesh);
    return mesh;
  }
  const halo = dots(vehicles.length, 5),
    rim = dots(vehicles.length, 6),
    core = dots(vehicles.length, 7);
  const cityDots = dots(hubs.length, 3);
  const labels = hubs.map(([x, y, en, hu, side = 1]) => {
    const label = cityName();
    const p = ground(x, y);
    group.add(label.sprite);
    return { ...label, en, hu, side, p };
  });

  // Four receivers over separate transport corridors. Their beams track
  // the closest moving vehicles, with packets flowing up from the roads.
  const units = satellites.map(() => new THREE.Vector3());
  const toMap = new THREE.Matrix4().compose(group.position, group.quaternion, group.scale).invert();
  const slots = units.length * 2;
  const pulses = dots(slots, 8);
  const beamPositions = new THREE.Float32BufferAttribute(new Float32Array(slots * 6), 3);
  const beamMaterial = routeMaterial.clone();
  const beams = new THREE.LineSegments(
    new THREE.BufferGeometry().setAttribute("position", beamPositions),
    beamMaterial,
  );
  beams.frustumCulled = false;
  beams.renderOrder = 4;
  group.add(beams);
  const matrix = new THREE.Matrix4(),
    packet = new THREE.Vector3();
  function mark(mesh: THREE.InstancedMesh, i: number, p: THREE.Vector3, r: number) {
    mesh.setMatrixAt(i, matrix.makeScale(r, 1, r).setPosition(p));
  }

  let lang = "";
  function setPalette(next: ScenePalette) {
    palette = next;
    const dark = next.line.r > next.fog.r;
    land.uniforms.dark.value = dark;
    for (const m of [cityDots.material, beamMaterial, routeMaterial, pulses.material])
      m.color.copy(next.line);
    rim.material.color.copy(next.fog);
    core.material.color.set(dark ? "#6ef5a5" : "#08763e");
    halo.material.color.copy(core.material.color);
    lang = "";
  }
  setPalette(palette);
  return {
    group,
    setPalette,
    update(time: number, amount: number, pixel: number, compact: boolean) {
      const language = document.documentElement.lang || "en";
      land.uniforms.amount.value = amount;
      const signal = THREE.MathUtils.smoothstep(amount, 0.1, 0.94);
      const text = THREE.MathUtils.smoothstep(amount, 0.48, 1);
      routeMaterial.opacity = 0.64 * signal;
      cityDots.material.opacity = text * 0.84;
      const fontSize = compact ? 10.5 : 14;
      labels.forEach(({ sprite, paint, en, hu, p, side }, i) => {
        if (lang !== language) paint(language === "hu" && hu ? hu : en, side, palette);
        sprite.visible = !compact || i < 6;
        sprite.scale.set(384 / 39, 72 / 39, 1).multiplyScalar(fontSize * pixel);
        sprite.position.copy(p);
        sprite.position.x += side * pixel * 3;
        sprite.material.opacity = text;
        mark(cityDots, i, p, pixel * (compact ? 1.7 : 2.4));
      });
      lang = language;
      halo.material.opacity = signal * 0.24;
      rim.material.opacity = core.material.opacity = signal;
      const r = pixel * (compact ? 2.45 : 3.3);
      vehicles.forEach(({ start, speed, length, path, position }, i) => {
        path.getPointAt(THREE.MathUtils.euclideanModulo(start + (time * speed) / length, 1), position);
        mark(halo, i, position, r * 2.35);
        mark(rim, i, position, r * 1.35);
        mark(core, i, position, r);
      });
      beamMaterial.opacity = signal * 0.48;
      pulses.material.opacity = signal;

      units.forEach((unit, i) => {
        unit.copy(satellites[i].position).applyMatrix4(toMap);
        let first = Infinity,
          second = Infinity,
          near = 0,
          next = 0;
        vehicles.forEach(({ position: p }, k) => {
          const d = (p.x - unit.x) ** 2 + (p.z - unit.z) ** 2;
          if (d < first) {
            second = first;
            next = near;
            first = d;
            near = k;
          } else if (d < second) {
            second = d;
            next = k;
          }
        });
        for (let j = 0; j < 2; j++) {
          const index = 2 * i + j,
            p = vehicles[j === 0 ? near : next].position;
          beamPositions.setXYZ(2 * index, p.x, p.y, p.z);
          beamPositions.setXYZ(2 * index + 1, unit.x, unit.y, unit.z);
          const phase = (index * 0.31 + time / 2.5) % 1;
          packet.lerpVectors(p, unit, phase);
          mark(pulses, index, packet, r * 0.6 * Math.min(1, Math.sin(phase * Math.PI) * 4));
        }
      });
      beamPositions.needsUpdate = true;
      for (const mesh of [halo, rim, core, cityDots, pulses]) mesh.instanceMatrix.needsUpdate = true;
    },
    dispose() {
      for (const l of labels) l.texture.dispose();
      for (const mesh of [halo, rim, core, cityDots, pulses]) mesh.dispose();
    },
  };
}

export function createEurope(palette: ScenePalette, satellites: THREE.Group[]) {
  const group = new THREE.Group();
  let view: ReturnType<typeof buildEurope> | undefined;
  const controller = new AbortController();
  const image = new Image();
  image.src = reliefUrl;
  const texture = new THREE.Texture(image);
  const ready = image.decode();
  Promise.all([
    ready,
    fetch(heightUrl, { signal: controller.signal }).then((response) => response.arrayBuffer()),
  ])
    .then(([, bytes]) => {
      if (controller.signal.aborted || bytes.byteLength !== (WIDTH / STEP + 1) * (HEIGHT / STEP + 1)) return;
      texture.needsUpdate = true;
      view = buildEurope(palette, texture, new Uint8Array(bytes), satellites);
      group.add(view.group);
    })
    .catch(() => {
      /* Keep the city view if the regional assets are unavailable. */
    });
  return {
    group,
    get ready() {
      return Boolean(view);
    },
    setPalette(next: ScenePalette) {
      palette = next;
      view?.setPalette(next);
    },
    update(time: number, amount: number, pixel: number, compact: boolean) {
      group.visible = amount > 0.001;
      if (group.visible) view?.update(time, amount, pixel, compact);
    },
    dispose() {
      controller.abort();
      texture.dispose();
      view?.dispose();
    },
  };
}
