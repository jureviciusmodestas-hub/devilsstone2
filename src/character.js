import * as THREE from 'three';

const FLAT = (c) => new THREE.MeshLambertMaterial({ color: c, flatShading: true });

// A simple blocky low-poly humanoid, built from primitives, with pivoted
// limbs so we can animate a walk/run cycle without any model files or a
// rigged skeleton. Colors are parameters so we can re-skin it per class later.
export function buildCharacter({
  skin = 0xe0b088,
  outfit = 0x3a5a8a,
  outfitDark = 0x2a4268,
  hair = 0x3a2a1a,
} = {}) {
  const root = new THREE.Group();

  const body = new THREE.Group();
  root.add(body);

  // torso
  const torso = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.72, 0.36), FLAT(outfit));
  torso.position.y = 1.18;
  torso.castShadow = true;
  body.add(torso);

  // belt
  const belt = new THREE.Mesh(new THREE.BoxGeometry(0.66, 0.12, 0.4), FLAT(outfitDark));
  belt.position.y = 0.86;
  belt.castShadow = true;
  body.add(belt);

  // head
  const head = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.42, 0.42), FLAT(skin));
  head.position.y = 1.78;
  head.castShadow = true;
  body.add(head);

  // hair cap (simple)
  const hairCap = new THREE.Mesh(new THREE.BoxGeometry(0.44, 0.16, 0.44), FLAT(hair));
  hairCap.position.y = 2.0;
  body.add(hairCap);

  // arms (pivoted at shoulder)
  function limb(w, h, d, color, px, py) {
    const pivot = new THREE.Group();
    pivot.position.set(px, py, 0);
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), FLAT(color));
    mesh.position.y = -h / 2;
    mesh.castShadow = true;
    pivot.add(mesh);
    return pivot;
  }

  const armL = limb(0.2, 0.62, 0.22, outfit, -0.42, 1.5);
  const armR = limb(0.2, 0.62, 0.22, outfit, 0.42, 1.5);
  body.add(armL, armR);

  const handL = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.18, 0.22), FLAT(skin));
  handL.position.y = -0.62;
  armL.add(handL);
  const handR = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.18, 0.22), FLAT(skin));
  handR.position.y = -0.62;
  armR.add(handR);

  const legL = limb(0.24, 0.72, 0.26, outfitDark, -0.18, 0.82);
  const legR = limb(0.24, 0.72, 0.26, outfitDark, 0.18, 0.82);
  body.add(legL, legR);

  // a simple weapon (sword) on the back for silhouette flavor
  const sword = new THREE.Group();
  const blade = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.9, 0.03), FLAT(0xc9ccd2));
  blade.position.y = 0.45;
  const hilt = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.16, 0.06), FLAT(0x5a3a22));
  sword.add(blade, hilt);
  sword.position.set(0, 1.5, -0.26);
  sword.rotation.z = Math.PI * 0.08;
  sword.rotation.x = Math.PI * 0.08;
  body.add(sword);

  root.traverse((o) => { if (o.isMesh) o.receiveShadow = true; });

  return {
    root,
    parts: { body, torso, head, armL, armR, legL, legR },
  };
}

// Advances a simple procedural walk-cycle animation. `speed01` is 0..1+
// (0 = idle, ~1 = full run), `t` is elapsed seconds.
export function animateCharacter(parts, speed01, t, airborne) {
  const amp = Math.min(speed01, 1.4);
  const freq = 7.5;
  const swing = Math.sin(t * freq) * amp * 0.9;

  if (airborne) {
    parts.legL.rotation.x = -0.4;
    parts.legR.rotation.x = 0.5;
    parts.armL.rotation.x = 0.6;
    parts.armR.rotation.x = -0.5;
  } else {
    parts.legL.rotation.x = swing;
    parts.legR.rotation.x = -swing;
    parts.armL.rotation.x = -swing * 0.8;
    parts.armR.rotation.x = swing * 0.8;
  }

  // a touch of body bob while moving
  parts.body.position.y = amp > 0.05 ? Math.abs(Math.sin(t * freq)) * 0.05 : 0;
}
