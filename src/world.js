import * as THREE from 'three';

// Simple deterministic PRNG so the world looks the same every time (no seed-file needed).
function mulberry32(seed) {
  return function () {
    seed |= 0; seed = (seed + 0x6D2B79F5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const FLAT = (c) => new THREE.MeshLambertMaterial({ color: c, flatShading: true });

function lowPolyTree(rng) {
  const g = new THREE.Group();
  const trunkH = 1.6 + rng() * 0.6;
  const trunk = new THREE.Mesh(
    new THREE.CylinderGeometry(0.12, 0.18, trunkH, 6),
    FLAT(0x6b4a2f)
  );
  trunk.position.y = trunkH / 2;
  trunk.castShadow = true;
  g.add(trunk);

  const leafColor = [0x3f7a3d, 0x47814a, 0x376b39][Math.floor(rng() * 3)];
  const tiers = 3;
  for (let i = 0; i < tiers; i++) {
    const h = 1.3 - i * 0.28;
    const r = 1.05 - i * 0.22;
    const cone = new THREE.Mesh(new THREE.ConeGeometry(r, h, 7), FLAT(leafColor));
    cone.position.y = trunkH - 0.2 + i * 0.75;
    cone.castShadow = true;
    cone.rotation.y = rng() * Math.PI;
    g.add(cone);
  }
  const s = 0.85 + rng() * 0.5;
  g.scale.setScalar(s);
  return g;
}

function lowPolyRock(rng) {
  const geo = new THREE.IcosahedronGeometry(0.5 + rng() * 0.5, 0);
  // jitter vertices for a chunky, hand-carved look
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    pos.setXYZ(
      i,
      pos.getX(i) * (0.85 + rng() * 0.3),
      pos.getY(i) * (0.7 + rng() * 0.3),
      pos.getZ(i) * (0.85 + rng() * 0.3)
    );
  }
  geo.computeVertexNormals();
  const m = new THREE.Mesh(geo, FLAT(0x7d7d78));
  m.rotation.set(rng() * Math.PI, rng() * Math.PI, rng() * Math.PI);
  m.castShadow = true;
  m.receiveShadow = true;
  return m;
}

function lowPolyBush(rng) {
  const g = new THREE.Group();
  const n = 3 + Math.floor(rng() * 2);
  for (let i = 0; i < n; i++) {
    const s = new THREE.Mesh(
      new THREE.IcosahedronGeometry(0.35 + rng() * 0.2, 0),
      FLAT(0x4d8a4a)
    );
    s.position.set((rng() - 0.5) * 0.5, 0.25 + rng() * 0.15, (rng() - 0.5) * 0.5);
    s.castShadow = true;
    g.add(s);
  }
  return g;
}

export const WORLD_SIZE = 140; // half-extent; playable area is [-WORLD_SIZE, WORLD_SIZE]

export function buildWorld(scene) {
  const rng = mulberry32(1337);

  // --- Ground ---
  const groundGeo = new THREE.PlaneGeometry(WORLD_SIZE * 2, WORLD_SIZE * 2, 60, 60);
  groundGeo.rotateX(-Math.PI / 2);
  // gentle noise so the ground isn't perfectly flat
  const gp = groundGeo.attributes.position;
  for (let i = 0; i < gp.count; i++) {
    const x = gp.getX(i), z = gp.getZ(i);
    const h = Math.sin(x * 0.04) * Math.cos(z * 0.04) * 0.6 + Math.sin(x * 0.11 + z * 0.07) * 0.25;
    gp.setY(i, h);
  }
  groundGeo.computeVertexNormals();
  const ground = new THREE.Mesh(groundGeo, FLAT(0x4c8a4f));
  ground.receiveShadow = true;
  scene.add(ground);

  function heightAt(x, z) {
    return (
      Math.sin(x * 0.04) * Math.cos(z * 0.04) * 0.6 +
      Math.sin(x * 0.11 + z * 0.07) * 0.25
    );
  }

  // --- a simple dirt path through the village clearing ---
  const pathMat = FLAT(0xa8905f);
  const pathGeo = new THREE.PlaneGeometry(3.2, WORLD_SIZE * 1.6, 1, 40);
  pathGeo.rotateX(-Math.PI / 2);
  const pp = pathGeo.attributes.position;
  for (let i = 0; i < pp.count; i++) {
    pp.setY(i, heightAt(pp.getX(i), pp.getZ(i)) + 0.02);
  }
  pathGeo.computeVertexNormals();
  const path = new THREE.Mesh(pathGeo, pathMat);
  scene.add(path);

  // --- scattered scenery, kept clear of the central clearing & path ---
  // obstacles: simple {x,z,radius} circles used for both player and camera
  // collision, so you can't walk (or see) straight through a tree/rock/hut.
  const obstacles = [];
  const scenery = new THREE.Group();
  const CLEAR_R = 10;
  for (let i = 0; i < 260; i++) {
    const x = (rng() - 0.5) * WORLD_SIZE * 1.9;
    const z = (rng() - 0.5) * WORLD_SIZE * 1.9;
    if (Math.hypot(x, z) < CLEAR_R) continue;
    if (Math.abs(x) < 2.2) continue; // keep the path clear
    const r = rng();
    let obj, radius;
    if (r < 0.62) { obj = lowPolyTree(rng); radius = 0.5; }
    else if (r < 0.85) { obj = lowPolyRock(rng); radius = 0.55; }
    else { obj = lowPolyBush(rng); radius = 0.5; }
    obj.position.set(x, heightAt(x, z), z);
    obj.rotation.y = rng() * Math.PI * 2;
    scenery.add(obj);
    obstacles.push({ x, z, radius });
  }
  scene.add(scenery);

  // --- a few simple low-poly huts around the central clearing, village-style ---
  function hut(x, z, rotY) {
    const g = new THREE.Group();
    const base = new THREE.Mesh(new THREE.BoxGeometry(2.6, 1.6, 2.6), FLAT(0x8a6a4a));
    base.position.y = 0.8;
    base.castShadow = true; base.receiveShadow = true;
    g.add(base);
    const roof = new THREE.Mesh(new THREE.ConeGeometry(2.1, 1.3, 4), FLAT(0x7a3a2a));
    roof.position.y = 1.6 + 0.65;
    roof.rotation.y = Math.PI / 4;
    roof.castShadow = true;
    g.add(roof);
    g.position.set(x, heightAt(x, z), z);
    g.rotation.y = rotY;
    return g;
  }
  const huts = new THREE.Group();
  const hutSpots = [
    [8, 6, 0.4], [-9, 7, -0.3], [7, -8, 1.1], [-8, -7, 2.4], [0, 11, 3.0],
  ];
  for (const [x, z, r] of hutSpots) {
    huts.add(hut(x, z, r));
    obstacles.push({ x, z, radius: 1.9 });
  }
  scene.add(huts);

  // --- a village well / fountain as a central landmark ---
  const well = new THREE.Group();
  const wellBase = new THREE.Mesh(new THREE.CylinderGeometry(1.3, 1.4, 0.9, 10), FLAT(0x8a8a86));
  wellBase.position.y = 0.45;
  wellBase.castShadow = true; wellBase.receiveShadow = true;
  well.add(wellBase);
  const wellWater = new THREE.Mesh(
    new THREE.CylinderGeometry(1.05, 1.05, 0.05, 10),
    new THREE.MeshLambertMaterial({ color: 0x2f6f9c })
  );
  wellWater.position.y = 0.92;
  well.add(wellWater);
  well.position.set(0, heightAt(0, 0), 0);
  scene.add(well);
  obstacles.push({ x: 0, z: 0, radius: 1.6 });

  return {
    heightAt,
    bounds: WORLD_SIZE - 2,
    obstacles, // {x,z,radius} circles for player movement collision
    collidableGroups: [scenery, huts, well], // meshes the camera shouldn't clip through
  };
}

export function buildSky(scene, renderer) {
  scene.background = new THREE.Color(0x8fcBe8);
  scene.fog = new THREE.Fog(0x9fd0e8, 40, 170);

  const hemi = new THREE.HemisphereLight(0xbfe3ff, 0x3a2f22, 0.9);
  scene.add(hemi);

  const sun = new THREE.DirectionalLight(0xfff1d0, 1.5);
  sun.position.set(-40, 60, 25);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  sun.shadow.camera.left = -60;
  sun.shadow.camera.right = 60;
  sun.shadow.camera.top = 60;
  sun.shadow.camera.bottom = -60;
  sun.shadow.camera.near = 1;
  sun.shadow.camera.far = 150;
  sun.shadow.bias = -0.0015;
  scene.add(sun);
  scene.add(sun.target);

  return { sun };
}
