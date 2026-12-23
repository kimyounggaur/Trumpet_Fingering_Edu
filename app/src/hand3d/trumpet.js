import {
  CylinderGeometry,
  Group,
  Mesh,
  MeshBasicMaterial,
  MeshPhysicalMaterial,
  MeshStandardMaterial,
  TorusGeometry,
  Vector3,
} from 'three';

export const VALVE_TRAVEL_M = 0.015;
export const SLIDE_TRAVEL_M = 0.012;

/** Centre radius of the third-slide finger ring: 21 mm inside, room for a finger that passes at an angle. */
const RING_RADIUS_M = 0.0122;
const clamp01 = value => Math.max(0, Math.min(1, Number(value) || 0));

function cylinder(radius, y0, y1, material, segments = 48) {
  const mesh = new Mesh(new CylinderGeometry(radius, radius, y1 - y0, segments), material);
  mesh.position.y = (y0 + y1) / 2;
  return mesh;
}

function tube(from, to, radius, material) {
  const a = new Vector3(...from);
  const b = new Vector3(...to);
  const direction = b.clone().sub(a);
  const mesh = new Mesh(new CylinderGeometry(radius, radius, direction.length(), 32), material);
  mesh.position.copy(a).add(b).multiplyScalar(0.5);
  mesh.quaternion.setFromUnitVectors(new Vector3(0, 1, 0), direction.normalize());
  return mesh;
}

/**
 * A deliberately plain valve section. It only exists so the hands have
 * something to press and hold; every position comes from the anchor nodes in
 * the GLB files, so the hand clips and this geometry cannot drift apart.
 *
 * `anchors`: { valveTops: {1,2,3: Vector3}, saddle: Vector3, ring: Vector3 }
 */
export function createReferenceTrumpet(anchors) {
  const brass = new MeshPhysicalMaterial({
    color: 0xe0b15a, metalness: 1, roughness: 0.22, clearcoat: 0.4, clearcoatRoughness: 0.08,
  });
  const pearl = new MeshPhysicalMaterial({
    color: 0xf3efe5, roughness: 0.18, clearcoat: 0.9, sheen: 0.5, sheenColor: 0xcfe0ff,
  });
  const steel = new MeshStandardMaterial({ color: 0xc8c9cc, metalness: 1, roughness: 0.3 });

  const group = new Group();
  group.name = 'reference-trumpet';
  const buttons = {};
  const halos = {};

  for (const valve of [1, 2, 3]) {
    const z = anchors.valveTops[valve].z;

    const casing = new Group();
    casing.position.set(0, 0, z);
    casing.add(
      cylinder(0.0115, -0.034, -0.025, brass),
      cylinder(0.0106, -0.104, -0.034, brass),
      cylinder(0.0115, -0.1155, -0.104, brass),
    );
    group.add(casing);

    const button = new Group();
    button.name = `valve-${valve}-button`;
    button.position.set(0, 0, z);
    button.add(
      cylinder(0.0085, -0.0075, -0.0007, brass),
      cylinder(0.0068, -0.0016, 0, pearl),
      cylinder(0.0024, -0.028, -0.007, steel, 16),
    );

    // A thin gold ring around the cap lights up with the press. The fingertip
    // covers most of the cap, so this is what keeps "which valve is down"
    // readable from every camera.
    const halo = new Mesh(
      new TorusGeometry(0.0094, 0.0007, 10, 56),
      new MeshBasicMaterial({ color: 0xffd45a, transparent: true, opacity: 0, depthWrite: false }),
    );
    halo.rotation.x = Math.PI / 2;
    halo.position.y = -0.0004;
    button.add(halo);

    group.add(button);
    buttons[valve] = button;
    halos[valve] = halo;
  }

  // Lead pipe: the left thumb rests under it, the right thumb hooks it.
  group.add(tube([0.0196, -0.047, 0.17], [0.0196, -0.047, -0.058], 0.0064, brass));

  // First slide saddle (left thumb) and the fixed slide tubes.
  const { saddle, ring } = anchors;
  for (const y of [-0.052, -0.076]) {
    group.add(tube([-0.018, y, 0.0255], [-0.018, y, 0.0715], 0.005, brass));
  }
  group.add(tube([-0.018, -0.0475, saddle.z - 0.008], [-0.018, -0.0475, saddle.z + 0.008], 0.0032, brass));

  // Third slide: tubes plus the finger ring the left ring finger pushes.
  const slide = new Group();
  slide.name = 'third-slide';
  // The upper tube sits higher and slimmer than the lower one so a life-size ring finger fits between them.
  for (const [dy, radius] of [[0.0128, 0.0044], [-0.013, 0.005]]) {
    slide.add(tube([-0.018, ring.y + dy, -0.0255], [-0.018, ring.y + dy, ring.z - 0.022], radius, brass));
  }
  const torus = new Mesh(new TorusGeometry(RING_RADIUS_M, 0.0016, 16, 64), brass);
  torus.position.copy(ring);
  torus.lookAt(ring.clone().add(new Vector3(1, 0, 0)));
  slide.add(torus);
  slide.add(tube([ring.x, ring.y - RING_RADIUS_M, ring.z], [-0.018, ring.y - 0.013, ring.z], 0.0016, brass));
  group.add(slide);

  return {
    group,
    /** progress: [p1, p2, p3] in 0..1, slideProgress in 0..1 */
    setProgress(progress, slideProgress) {
      for (const valve of [1, 2, 3]) {
        const p = clamp01(progress[valve - 1]);
        buttons[valve].position.y = -VALVE_TRAVEL_M * p;
        halos[valve].material.opacity = 0.9 * p * p * (3 - 2 * p);
      }
      slide.position.z = -SLIDE_TRAVEL_M * clamp01(slideProgress);
    },
    dispose() {
      group.traverse(node => {
        node.geometry?.dispose?.();
        node.material?.dispose?.();
      });
    },
  };
}
