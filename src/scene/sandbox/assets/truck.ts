import * as THREE from "three";
import type { ScenePalette } from "../../palette";
import {
  accentFill,
  applyPalette,
  disposeObject,
  edgeMaterial,
  edgesFor,
  glassFill,
  lineSegments,
  panelFill,
} from "../../materials";
import { createTextDecal } from "../../decal";
import type { SceneAsset } from "../../assets/types";

/* A Scania S-series tractor unit, by silhouette rather than by badge.
   The shape cues that make it read as an S rather than a generic cab-over:

     - a very tall, upright flat front (roof ≈ 3.9 m) with only a slight
       taper where the roof meets the screen
     - a deep windscreen set high, over a body-colour band
     - a large slatted grille with angular headlamp units OUTBOARD of it
     - a deep, stepped bumper with a lower valance and inset fog lamps
     - a roof spoiler carrying marker lights along its leading edge
     - swept side glazing above a sculpted wheel opening
     - mirrors on slim arms hung from the top of the A-pillar

   Local space, and the rule that matters most here:
     +X is FORWARD — the front bumper has the LARGEST x
     +Y is up, ground at y = 0
     +Z is the width axis */

const NOSE = 2.62;
/** Corner rounding on the cab extrusion. */
const CAB_BEVEL = 0.13;
/**
 * Where the cab's front face actually is. The bevel pushes the extrusion's
 * mid-section proud of the profile by `bevelSize`, so the visible face is at
 * NOSE + CAB_BEVEL. Panels placed at NOSE land *inside* the solid body and
 * vanish — which is exactly what happened to the windscreen, grille and
 * headlamps on the first pass at this shape.
 */
const FACE = NOSE + CAB_BEVEL;
const HALF_W = 1.24;
const ROOF = 3.88;
const WHEEL_RADIUS = 0.56;
const TRACK = 1.05;
const FRONT_AXLE = 1.8;

/* The semi-trailer. Derived rather than written out at each call site: the rear
   doors, underrun bar, mudflaps, ribbing, rear bogie and chassis all key off
   these, so the length is one number.

   The box runs the full length of the underframe. Previously the chassis rail
   carried on past the container and the trailer read as a skeleton with a short
   box bolted to the front of it. */
const TRAILER_FRONT = -0.6;
const TRAILER_LENGTH = 16.5;
const TRAILER_REAR = TRAILER_FRONT - TRAILER_LENGTH;
const TRAILER_MID = (TRAILER_FRONT + TRAILER_REAR) / 2;
/** Chassis runs from under the cab to the back of the box, and stops there. */
const CHASSIS_FRONT = 0.9;

/**
 * The tractor's drive axle, at the back of its chassis.
 *
 * The shared model has no such thing — a single steer axle and then nothing
 * until the trailer, which is why the tractor read as a cab balanced on one
 * wheel. A tractor carries its load on the drive axle; the fifth wheel sits
 * over it, and that is the whole reason the coupling is where it is.
 *
 * Set well back, from the reference rather than from a rule of thumb: measured
 * off the photograph the drive wheel sits ~2.1m behind the trailer's nose,
 * which puts it here and makes the wheelbase 4.3m. Longer than the 3.6–4.0m a
 * real 4x2 usually runs — but the long gap between the axles, with the fairing
 * filling it, is the thing that reads as a tractor unit rather than a van, and
 * the photograph is the brief.
 */
const DRIVE_AXLE = -2.5;

/**
 * The trailer's bogie: three axles, close-coupled at the rear.
 *
 * Derived from one spacing rather than written out, so the group stays evenly
 * pitched if the trailer length or the bogie position moves. The rearmost sits
 * far enough forward of the doors to leave the underrun bar its clearance.
 */
const BOGIE_SPACING = 1.3;
const BOGIE_FRONT = TRAILER_REAR + 4.5;
const BOGIE = [0, 1, 2].map((i) => BOGIE_FRONT - BOGIE_SPACING * i);

/* Five axles: steer, drive, and a tri-axle trailer bogie. */
const AXLES = [FRONT_AXLE, DRIVE_AXLE, ...BOGIE];

/**
 * Tall and upright, but with the roof sweeping down into the screen header on
 * a long curve rather than a straight chamfer. Together with the bevelled
 * extrusion below, this is what stops the front reading as a plain box.
 */
function cabProfile() {
  const shape = new THREE.Shape();
  shape.moveTo(0, 0.44);
  shape.lineTo(0, 3.32);
  shape.quadraticCurveTo(0.04, ROOF, 0.28, ROOF);
  shape.lineTo(1.84, 3.8);
  shape.quadraticCurveTo(2.42, 3.78, 2.5, 3.46);
  shape.lineTo(NOSE, 3.07);
  shape.lineTo(NOSE, 0.44);
  // Allow for the bevel growing inward around the steer tyre.
  shape.lineTo(FRONT_AXLE + 0.78, 0.44);
  shape.absarc(FRONT_AXLE, WHEEL_RADIUS, 0.78, 0, Math.PI, false);
  shape.lineTo(FRONT_AXLE - 0.78, 0.44);
  shape.closePath();
  return shape;
}

/** Rounded rectangle centred on the origin, in the shape's own XY plane. */
function roundedRect(w: number, h: number, r: number) {
  const x = w / 2;
  const y = h / 2;
  const shape = new THREE.Shape();
  shape.moveTo(-x + r, -y);
  shape.lineTo(x - r, -y);
  shape.quadraticCurveTo(x, -y, x, -y + r);
  shape.lineTo(x, y - r);
  shape.quadraticCurveTo(x, y, x - r, y);
  shape.lineTo(-x + r, y);
  shape.quadraticCurveTo(-x, y, -x, y - r);
  shape.lineTo(-x, -y + r);
  shape.quadraticCurveTo(-x, -y, -x + r, -y);
  return shape;
}

/** Point pairs tracing an arc, for wheel arches. */
function arcSegments(
  cx: number,
  cy: number,
  r: number,
  a0: number,
  a1: number,
  steps: number,
  z: number,
) {
  const points: number[] = [];
  for (let i = 0; i < steps; i += 1) {
    const t0 = a0 + ((a1 - a0) * i) / steps;
    const t1 = a0 + ((a1 - a0) * (i + 1)) / steps;
    points.push(cx + Math.cos(t0) * r, cy + Math.sin(t0) * r, z);
    points.push(cx + Math.cos(t1) * r, cy + Math.sin(t1) * r, z);
  }
  return points;
}

export type SandboxTruck = SceneAsset & { setDoors(open: number): void; setDriverDoor(open: number): void };

export function proceduralTruck(palette: ScenePalette): SandboxTruck {
  const group = new THREE.Group();
  const wheels: THREE.Mesh[] = [];

  const fill = panelFill(palette);
  const glass = glassFill(palette);
  const accent = accentFill(palette);
  const edge = edgeMaterial(palette);
  const edgeDim = edgeMaterial(palette, true);
  const materials: THREE.Material[] = [fill, glass, accent, edge, edgeDim];

  const addBox = (
    size: [number, number, number],
    at: [number, number, number],
    material: THREE.Material = fill,
    outline = edge,
  ) => {
    const geometry = new THREE.BoxGeometry(...size);
    geometry.translate(...at);
    group.add(new THREE.Mesh(geometry, material), edgesFor(geometry, outline));
    return geometry;
  };

  // Front panels use lateral and vertical coordinates. Side panels use
  // longitudinal and vertical coordinates, including the moving door.
  type Profile = [number, number][];
  function panel(points: Profile, offset: number, material: THREE.Material, front = true, outline = edge) {
    const shape = new THREE.Shape(points.map(([x, y]) => new THREE.Vector2(x, y)));
    const geometry = new THREE.ShapeGeometry(shape);
    if (front) geometry.rotateY(Math.PI / 2).translate(FACE + offset, 0, 0);
    else geometry.translate(0, 0, offset);
    group.add(new THREE.Mesh(geometry, material), edgesFor(geometry, outline));
  }

  // --- Chassis -----------------------------------------------------------
  for (const z of [0.82, -0.82]) {
    addBox(
      [CHASSIS_FRONT - TRAILER_REAR, 0.16, 0.14],
      [(CHASSIS_FRONT + TRAILER_REAR) / 2, 0.86, z],
      fill,
      edgeDim,
    );
  }
  /* The fifth wheel: the platform the trailer rides on, and the plate it
     pivots about. The shared model has a single small block here; in the
     reference this is a visible deck spanning the chassis behind the cab, with
     the trailer nose overhanging it and the drive axle directly underneath.
     Sat between the chassis rails (top at 0.94) and the trailer floor (1.0), so
     it fills the gap that previously read as the trailer floating. */
  addBox([2.4, 0.14, 1.9], [-2.2, 1.0, 0], fill, edgeDim); // coupling deck
  // The ramped lead-in behind the plate, where the kingpin slides on.
  addBox([0.7, 0.09, 1.5], [-3.3, 0.99, 0], fill, edgeDim);
  // Cross-members under the deck, so it reads as structure rather than a slab.
  for (const x of [-1.3, -2.2, -3.0]) {
    addBox([0.1, 0.12, 1.75], [x, 0.9, 0], fill, edgeDim);
  }

  /* Mudguards over the drive axle. Arcs rather than panels — the same
     vocabulary the front wheel arch uses, and the only thing that describes a
     curve in a model with no shading. */
  const GUARD_Z = TRACK + 0.2; // just outboard of the tyre, not inside it
  for (const z of [GUARD_Z, -GUARD_Z]) {
    group.add(
      lineSegments(
        arcSegments(DRIVE_AXLE, WHEEL_RADIUS, 0.8, 0.12, Math.PI - 0.12, 12, z),
        edgeDim,
      ),
    );
  }

  /* No landing legs. They were here to fill the space under the trailer nose,
     and the drive axle moving back is what that space was actually asking for —
     a tractor with its wheels in the right place needs no propping up. */

  /** Rounded panel standing on the front face, facing +X. */
  const facePanel = (
    w: number,
    h: number,
    r: number,
    thickness: number,
    at: [number, number, number],
    material: THREE.Material = fill,
    outline = edge,
  ) => {
    const geometry = new THREE.ExtrudeGeometry(roundedRect(w, h, r), {
      depth: thickness,
      bevelEnabled: false,
      curveSegments: 4,
    });
    geometry.rotateY(Math.PI / 2);
    geometry.translate(...at);
    group.add(new THREE.Mesh(geometry, material), edgesFor(geometry, outline));
  };

  /** Slab with a rounded plan, extruded upward — bumpers, spoilers, visors. */
  const planSlab = (
    depth: number,
    width: number,
    r: number,
    height: number,
    at: [number, number, number],
    material: THREE.Material = fill,
    outline = edge,
  ) => {
    const geometry = new THREE.ExtrudeGeometry(roundedRect(depth, width, r), {
      depth: height,
      bevelEnabled: false,
      curveSegments: 5,
    });
    geometry.rotateX(-Math.PI / 2);
    geometry.translate(...at);
    group.add(new THREE.Mesh(geometry, material), edgesFor(geometry, outline));
  };

  // --- Cab shell ---------------------------------------------------------
  // Bevelled extrusion: the bevel runs along the extrusion caps, which are the
  // cab's left and right sides, so it rounds every vertical corner where the
  // front face meets a flank. That chamfer plus the curved roof profile is what
  // takes the front away from a plain rectangle.
  const cabGeometry = new THREE.ExtrudeGeometry(cabProfile(), {
    depth: HALF_W * 2 - CAB_BEVEL * 2,
    bevelEnabled: true,
    bevelSegments: 3,
    bevelSize: CAB_BEVEL,
    bevelThickness: CAB_BEVEL,
    curveSegments: 12,
  });
  cabGeometry.translate(0, 0, -(HALF_W - CAB_BEVEL));
  // A 20° threshold keeps a contour line on each chamfer and roof facet. Higher
  // and the rounding renders as an unlit grey blob with no outline at all.
  group.add(new THREE.Mesh(cabGeometry, fill), edgesFor(cabGeometry, edge, 20));

  // Full-width visor and recessed destination panel above the windscreen.
  planSlab(0.44, 2.43, 0.12, 0.22, [FACE - 0.09, 2.98, 0]);
  panel([[-0.93, 3.26], [0.93, 3.26], [0.82, 3.58], [-0.82, 3.58]], -0.035, glass);
  for (const z of [-0.9, -0.32, 0, 0.32, 0.9]) {
    facePanel(0.15, 0.035, 0.015, 0.018, [FACE + 0.13, 3.12, z], accent, edgeDim);
  }
  facePanel(2.26, 0.93, 0.11, 0.035, [FACE, 2.54, 0], glass);
  for (const z of [-0.95, 0.02]) {
    group.add(lineSegments([FACE + 0.05, 2.12, z, FACE + 0.05, 2.17, z + 0.83], edge));
  }

  // The upper mask drops into a V between the swept running lights.
  panel([[-1.12, 2.05], [1.12, 2.05], [0.7, 1.91], [0.53, 1.62],
    [-0.53, 1.62], [-0.7, 1.91]], 0.045, glass);
  // Stepped grille with progressively narrower openings towards the bumper.
  for (const [top, bottom, width, base] of [
    [1.59, 1.39, 0.94, 0.9], [1.34, 1.13, 0.88, 0.84],
    [1.08, 0.89, 0.82, 0.78], [0.84, 0.68, 0.76, 0.72],
    [0.63, 0.49, 0.71, 0.59],
  ]) {
    panel([[-width, top], [width, top], [base, bottom + 0.025],
      [0, bottom], [-base, bottom + 0.025]], 0.075, glass);
  }
  planSlab(0.38, 2.48, 0.14, 0.24, [FACE - 0.05, 0.23, 0]);
  facePanel(0.49, 0.13, 0.02, 0.02, [FACE + 0.14, 0.35, 0]);

  const driverDoor = new THREE.Group();
  driverDoor.position.set(2.46, 0, HALF_W + 0.035);
  group.add(driverDoor);
  for (const sign of [-1, 1]) {
    const lamp = (points: Profile, material: THREE.Material) =>
      panel(points.map(([x, y]) => [sign * x, y]), 0.085, material);
    lamp([[0.7, 1.78], [0.78, 1.9], [1.1, 2], [1.04, 1.85]], accent);
    lamp([[0.78, 0.72], [0.84, 0.94], [1.13, 1], [1.16, 0.78]], glass);
    lamp([[0.8, 0.53], [0.82, 0.64], [1.12, 0.69], [1.06, 0.56]], accent);

    const z = sign * (HALF_W + 0.015);
    const door: Profile = [[0.62, 1.06], [0.62, 3.13], [0.82, 3.32],
      [2.28, 3.24], [2.46, 3], [2.46, 1.23], [2.18, 1.37],
      [1.49, 1.37], [1.06, 1.06]];
    if (sign > 0) panel(door, z, glass, false, edgeDim);
    const sideStart = group.children.length;
    const skin = sign > 0 ? driverDoor.position.z : z;
    panel(door, skin, fill, false);
    panel([[0.89, 3.04], [2.35, 3], [2.43, 2.09], [1.18, 2.22],
      [1.02, 2.31], [0.86, 2.65]], skin + sign * 0.012, glass, false);
    panel([[1.18, 1.61], [1.22, 1.77], [1.36, 1.8], [1.36, 1.61]],
      skin + sign * 0.02, glass, false, edgeDim);
    const trim = skin + sign * 0.025;
    group.add(lineSegments([
      1.36, 2.21, trim, 1.36, 3.02, trim,
      0.65, 2.08, trim, 2.46, 1.87, trim,
      1.08, 2.02, trim, 1.08, 1.42, trim,
      1.08, 1.42, trim, 0.65, 1.42, trim,
    ], edgeDim));
    // Split mirrors and upper and lower supports.
    for (const y of [2.12, 3.02]) {
      addBox([0.065, 0.055, 0.27], [2.32, y, sign * 1.35], fill, edgeDim);
    }
    for (const [y, height] of [[2.42, 0.51], [2.85, 0.26]]) {
      addBox([0.15, height, 0.22], [2.32, y, sign * 1.47], fill);
    }
    if (sign > 0) {
      for (const detail of group.children.slice(sideStart)) {
        detail.position.sub(driverDoor.position);
        driverDoor.add(detail);
      }
    }

    group.add(lineSegments(arcSegments(FRONT_AXLE, WHEEL_RADIUS, 0.73, 0, Math.PI, 22, z), edge));
    for (const y of [0.36, 0.58, 0.8]) {
      addBox([0.49, 0.045, 0.12], [0.64, y, z], glass, edgeDim);
    }
    addBox([2.12, 0.63, 0.06], [-0.7, 0.69, sign * (HALF_W - 0.02)], fill, edgeDim);

  }

  // Exhaust stack and fuel tank.
  const stackGeometry = new THREE.CylinderGeometry(0.09, 0.09, 2.6, 10);
  stackGeometry.translate(0.15, 2.3, 1.12);
  group.add(new THREE.Mesh(stackGeometry, fill), edgesFor(stackGeometry, edgeDim));

  const tankGeometry = new THREE.CylinderGeometry(0.36, 0.36, 1.4, 12);
  tankGeometry.rotateZ(Math.PI / 2);
  tankGeometry.translate(-1.05, 0.78, -0.83);
  group.add(new THREE.Mesh(tankGeometry, fill), edgesFor(tankGeometry, edgeDim));

  // --- Trailer -----------------------------------------------------------
  addBox([TRAILER_LENGTH, 3.0, 2.55], [TRAILER_MID, 2.5, 0]);

  const ribPoints: number[] = [];
  for (let x = TRAILER_FRONT - 1.0; x > TRAILER_REAR + 0.5; x -= 0.95) {
    ribPoints.push(x, 1.05, 1.28, x, 3.95, 1.28);
    ribPoints.push(x, 1.05, -1.28, x, 3.95, -1.28);
  }
  group.add(lineSegments(ribPoints, edgeDim));

  /* Rear doors, hinged rather than painted on.
   *
   * Each leaf hangs from the outer corner and swings backward, so a rotation
   * about y opens it the way a real one goes. The panel is built running inward
   * from its hinge, which is what lets the hinge sit at the group's origin and
   * the whole leaf turn about it — geometry placed symmetrically would need the
   * pivot fudging afterwards. */
  const doors = [1, -1].map((side) => {
    const hinge = new THREE.Group();
    hinge.position.set(TRAILER_REAR - 0.01, 2.5, side * 1.25);
    const geometry = new THREE.PlaneGeometry(1.25, 2.76);
    geometry.rotateY(Math.PI / 2);
    geometry.translate(0, 0, -side * 0.625);
    hinge.add(new THREE.Mesh(geometry, fill), edgesFor(geometry, edge));
    group.add(hinge);
    return { hinge, side };
  });

  group.add(
    lineSegments(
      [
        TRAILER_REAR - 0.02, 1.18, 0.28, TRAILER_REAR - 0.02, 3.82, 0.28,
        TRAILER_REAR - 0.02, 1.18, -0.28, TRAILER_REAR - 0.02, 3.82, -0.28,
        TRAILER_REAR, 4.0, 1.27, TRAILER_FRONT, 4.0, 1.27,
        TRAILER_REAR, 4.0, -1.27, TRAILER_FRONT, 4.0, -1.27,
      ],
      edgeDim,
    ),
  );

  // Operator branding down both flanks, the way a fleet liveries its trailers.
  const decal = createTextDecal("ATLASZ", palette.line);
  const decalMaterial = new THREE.MeshBasicMaterial({
    map: decal.texture,
    transparent: true,
    // FrontSide, not DoubleSide: the trailer panels are slightly translucent, so
    // a double-sided decal shows through mirror-imaged from the far flank.
    side: THREE.FrontSide,
    depthWrite: false,
  });
  const badge = new THREE.Mesh(new THREE.PlaneGeometry(0.94, 0.29), decalMaterial);
  badge.rotation.y = Math.PI / 2;
  badge.position.set(FACE + 0.055, 1.83, 0);
  badge.renderOrder = 3;
  group.add(badge);

  // Leave a margin around the trailer lettering.
  for (const z of [1.3, -1.3]) {
    const panel = new THREE.PlaneGeometry(TRAILER_LENGTH - 2.6, 2.3);
    if (z < 0) panel.rotateY(Math.PI); // face outward, so the text is not mirrored
    panel.translate(TRAILER_MID, 2.6, z);
    const mesh = new THREE.Mesh(panel, decalMaterial);
    mesh.renderOrder = 3; // over the flank ribbing
    group.add(mesh);
  }

  addBox([0.14, 0.12, 2.2], [TRAILER_REAR + 0.1, 0.62, 0], fill, edgeDim); // underrun bar
  for (const z of [0.7, -0.7]) {
    addBox([0.04, 0.5, 0.42], [TRAILER_REAR + 0.85, 0.4, z], fill, edgeDim); // mudflaps
  }

  // --- Wheels ------------------------------------------------------------
  const tireGeometry = new THREE.CylinderGeometry(WHEEL_RADIUS, WHEEL_RADIUS, 0.36, 22);
  tireGeometry.rotateX(Math.PI / 2);
  const hubGeometry = new THREE.CylinderGeometry(0.23, 0.23, 0.4, 12);
  hubGeometry.rotateX(Math.PI / 2);
  const tireEdges = new THREE.EdgesGeometry(tireGeometry, 22);
  const hubEdges = new THREE.EdgesGeometry(hubGeometry, 22);

  // Rim spokes, so the wheels read as alloys once they are turning.
  const spokePoints: number[] = [];
  for (let i = 0; i < 8; i += 1) {
    const a = (i / 8) * Math.PI * 2;
    spokePoints.push(
      Math.cos(a) * 0.24, Math.sin(a) * 0.24, 0.19,
      Math.cos(a) * 0.31, Math.sin(a) * 0.31, 0.19,
    );
  }
  for (const radius of [0.31, 0.46]) {
    spokePoints.push(...arcSegments(0, 0, radius, 0, Math.PI * 2, 32, 0.19));
  }
  const spokeGeometry = new THREE.BufferGeometry();
  spokeGeometry.setAttribute("position", new THREE.Float32BufferAttribute(spokePoints, 3));

  for (const x of AXLES) {
    for (const z of [TRACK, -TRACK]) {
      const wheel = new THREE.Mesh(tireGeometry, fill);
      wheel.position.set(x, WHEEL_RADIUS, z);

      const tireOutline = new THREE.LineSegments(tireEdges, edge);
      const hub = new THREE.Mesh(hubGeometry, fill);
      const hubOutline = new THREE.LineSegments(hubEdges, edgeDim);
      const spokes = new THREE.LineSegments(spokeGeometry, edgeDim);
      tireOutline.renderOrder = 2;
      hubOutline.renderOrder = 2;
      spokes.renderOrder = 2;
      spokes.scale.z = Math.sign(z);
      wheel.add(tireOutline, hub, hubOutline, spokes);

      wheels.push(wheel);
      group.add(wheel);
    }
  }

  const bounds = new THREE.Box3().setFromObject(group);

  /* Swing, in radians, at fully open. Not the 270° a real door goes — at that
     angle the leaf lies flat along the trailer's side and disappears into its
     own silhouette, which reads as no door at all. This much stands proud. */
  const DOOR_OPEN = 1.92;

  return {
    object3D: group,

    /** 0 shut, 1 open. Driven by whatever scene is loading the vehicle. */
    setDriverDoor(open) { driverDoor.rotation.y = Math.max(0, Math.min(1, open)) * 1.75; },
    setDoors(open: number) {
      const t = Math.min(1, Math.max(0, open));
      for (const { hinge, side } of doors) hinge.rotation.y = side * DOOR_OPEN * t;
    },

    bounds,
    anchorPoints: {
      cab: new THREE.Vector3(1.3, 2.3, 0),
      hood: new THREE.Vector3(NOSE + 0.2, 1.7, 0),
      trailer: new THREE.Vector3(TRAILER_MID, 2.5, 0),
      rear: new THREE.Vector3(TRAILER_REAR, 2.1, 0),
      roof: new THREE.Vector3(TRAILER_MID, 4.0, 0),
      whole: bounds.getCenter(new THREE.Vector3()),
    },
    setPalette(next) {
      applyPalette(materials, next);
      decal.recolor(next.line);
    },
    update(elapsed, delta) {
      for (const wheel of wheels) wheel.rotation.z -= delta * 2.4;
      group.position.y = Math.sin(elapsed * 0.6) * 0.035;
    },
    dispose() {
      disposeObject(group);
      tireEdges.dispose();
      hubEdges.dispose();
      spokeGeometry.dispose();
      decal.dispose();
    },
  };
}
