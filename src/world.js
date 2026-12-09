import * as THREE from 'three';
import {
  TOWN_OFFSET, VILLAGE_START_RAW, VILLAGE_BUILDINGS, VILLAGE_NPCS, VILLAGE_LANDMARKS,
  VILLAGE_TORCHES, VILLAGE_BARRELS, VILLAGE_TRAIL_TORCHES, VILLAGE_FENCE,
  FOREST_HUT_TORCHES, FOREST_HUT_BARRELS,
  SPIDER_WOODS_OUTER_TILES, SPIDER_WOODS_MONSTERS,
} from './village-data.js';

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

// The original 2D game packs buildings only 1-2 tiles apart, which reads
// fine as flat isometric art but makes real 3D roofs/walls overlap. We keep
// every building's own footprint size as-is (so huts stay hut-sized) but
// spread the whole layout's positions apart by this factor, which preserves
// every direction/proportion exactly while giving roofs room to breathe.
const VILLAGE_SCALE = 1.8;

// converts the original game's (x,y) tile coordinates to our (x,z) world
// coordinates, recentered so the village's TOWN point sits at the origin
// and spread apart by VILLAGE_SCALE
const toWorld = (x, y) => ({
  x: (x - TOWN_OFFSET.x) * VILLAGE_SCALE,
  z: (y - TOWN_OFFSET.y) * VILLAGE_SCALE,
});

// nudges a point outside every building's rectangular footprint (plus a
// small margin), so an NPC standing near a door never ends up clipped
// inside a wall or under a roof — pushes out along whichever axis is
// closest to the edge.
function keepOutsideBuildings(x, z, builtBuildings, margin = 0.55) {
  for (const b of builtBuildings) {
    const halfW = b.w / 2 + margin, halfD = b.d / 2 + margin;
    const dx = x - b.x, dz = z - b.z;
    if (Math.abs(dx) >= halfW || Math.abs(dz) >= halfD) continue; // already clear
    const pushX = halfW - Math.abs(dx), pushD = halfD - Math.abs(dz);
    if (pushX < pushD) x += Math.sign(dx || 1) * pushX;
    else z += Math.sign(dz || 1) * pushD;
  }
  return { x, z };
}

// a small canvas-texture sprite for floating name/role labels above
// buildings and NPCs — always faces the camera, reads from any angle
function makeLabel(text, color = '#ffffff', scale = 1) {
  const canvas = document.createElement('canvas');
  canvas.width = 256; canvas.height = 64;
  const ctx = canvas.getContext('2d');
  ctx.font = '600 30px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.lineWidth = 6;
  ctx.strokeStyle = 'rgba(10,12,18,.85)';
  ctx.strokeText(text, 128, 34);
  ctx.fillStyle = color;
  ctx.fillText(text, 128, 34);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  const mat = new THREE.SpriteMaterial({ map: tex, depthWrite: false, transparent: true });
  const sprite = new THREE.Sprite(mat);
  sprite.scale.set(2.6 * scale, 0.65 * scale, 1);
  return sprite;
}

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

// Builds one ported Dawn Village building from the original game's data
// (footprint w×d tiles, roof colors, and the v2/thatch/tower/log/chim flags
// that drove its look in the 2D renderer).
function villageBuilding(b) {
  const g = new THREE.Group();
  const wallH = b.tower ? 4.4 : b.v2 ? 2.3 : 1.7;
  const wallColor = b.log ? 0x8a6a46 : 0x9a8468;
  const base = new THREE.Mesh(new THREE.BoxGeometry(b.w, wallH, b.d), FLAT(wallColor));
  base.position.y = wallH / 2;
  base.castShadow = true; base.receiveShadow = true;
  g.add(base);

  if (b.tower) {
    // the mage's tower: a tall cylinder with a conical cap, not a hip roof
    const cyl = new THREE.Mesh(new THREE.CylinderGeometry(b.w * 0.5, b.w * 0.55, wallH, 8), FLAT(wallColor));
    cyl.position.y = wallH / 2;
    cyl.castShadow = true;
    g.remove(base);
    g.add(cyl);
    const cap = new THREE.Mesh(new THREE.ConeGeometry(b.w * 0.62, 1.6, 8), FLAT(b.roof));
    cap.position.y = wallH + 0.8;
    cap.castShadow = true;
    g.add(cap);
  } else {
    const roofH = b.v2 ? 1.15 : 0.9;
    // half-diagonal of the footprint, plus a small eave overhang — NOT the
    // full diagonal, which made roofs wide enough to overlap a neighbor's
    const roof = new THREE.Mesh(new THREE.ConeGeometry(Math.hypot(b.w, b.d) / 2 * 1.08, roofH, 4), FLAT(b.roof));
    roof.position.y = wallH + roofH / 2 - 0.1;
    roof.rotation.y = Math.PI / 4;
    roof.scale.set(b.w / Math.max(b.w, b.d), 1, b.d / Math.max(b.w, b.d));
    roof.castShadow = true;
    g.add(roof);
  }

  if (b.chim) {
    const chim = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.9, 0.3), FLAT(0x6a6a66));
    chim.position.set(b.w * 0.28, wallH + 0.55, -b.d * 0.22);
    chim.castShadow = true;
    g.add(chim);
  }

  const SIGN_LABEL = {
    smith: ['⚒ Kalvis', '⚒ Smith'], armor: ['🛡 Šarvai', '🛡 Armor'],
    herb: ['🌿 Žolininkė', '🌿 Herbalist'], herb2: ['🌿 Girininkas', '🌿 Forester'],
    scroll: ['📜 Burtininkas', '📜 Wizard'], tailor: ['🧵 Siuvėjas', '🧵 Tailor'],
  };
  if (b.sign && SIGN_LABEL[b.sign]) {
    const label = makeLabel(SIGN_LABEL[b.sign][0], '#ffe9a8', 0.85);
    label.position.set(0, wallH + (b.tower ? 1.9 : 1.1), b.d / 2 + 0.05);
    g.add(label);
  }

  return g;
}

function villageNPC(data) {
  const g = new THREE.Group();
  // a simple blocky standee — distinct from the player model, low-poly,
  // just enough to read as "a person standing here" at a glance
  const bodyColor = { smith: 0x8a5a3a, armor: 0x7a8aa0, herb: 0x5a8a52, mage: 0x6a4a9a, quest: 0xb89a3a, craft: 0x9a6a3a, forest: 0x4a6a3a }[data.shop] || 0x8a8a8a;
  const torso = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.8, 0.3), FLAT(bodyColor));
  torso.position.y = 1.0;
  torso.castShadow = true;
  g.add(torso);
  const head = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.34, 0.34), FLAT(0xe3b78f));
  head.position.y = 1.55;
  head.castShadow = true;
  g.add(head);
  const legs = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.7, 0.26), FLAT(0x3a3a3a));
  legs.position.y = 0.35;
  g.add(legs);

  const label = makeLabel(data.name[0], '#ffffff', 0.9);
  label.position.y = 2.15;
  g.add(label);

  return g;
}

function landmark(kind) {
  if (kind === 'fountain') {
    const g = new THREE.Group();
    const base = new THREE.Mesh(new THREE.CylinderGeometry(1.3, 1.4, 0.9, 10), FLAT(0x8a8a86));
    base.position.y = 0.45;
    base.castShadow = true; base.receiveShadow = true;
    g.add(base);
    const water = new THREE.Mesh(new THREE.CylinderGeometry(1.05, 1.05, 0.05, 10), new THREE.MeshLambertMaterial({ color: 0x2f6f9c }));
    water.position.y = 0.92;
    g.add(water);
    return { mesh: g, radius: 1.6 };
  }
  if (kind === 'shadoof') {
    const g = new THREE.Group();
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.12, 2.2, 6), FLAT(0x6b4a2f));
    post.position.y = 1.1;
    g.add(post);
    const beam = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.12, 2.6), FLAT(0x6b4a2f));
    beam.position.set(0, 2.1, 0.3);
    beam.rotation.x = 0.5;
    g.add(beam);
    return { mesh: g, radius: 0.5 };
  }
  // shrine
  const g = new THREE.Group();
  const stand = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.65, 0.5, 6), FLAT(0x8a8278));
  stand.position.y = 0.25;
  g.add(stand);
  const top = new THREE.Mesh(new THREE.IcosahedronGeometry(0.3, 0), FLAT(0xdfc878));
  top.position.y = 0.75;
  g.add(top);
  return { mesh: g, radius: 0.9 };
}

// a wooden post with a lit, glowing tip — original game's O_TORCH
function villageTorch() {
  const g = new THREE.Group();
  const post = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.08, 1.1, 6), FLAT(0x5a3f28));
  post.position.y = 0.55;
  post.castShadow = true;
  g.add(post);
  const flame = new THREE.Mesh(
    new THREE.ConeGeometry(0.14, 0.3, 6),
    new THREE.MeshBasicMaterial({ color: 0xffa23c })
  );
  flame.position.y = 1.2;
  g.add(flame);
  const glow = new THREE.PointLight(0xffa23c, 0.9, 5, 2);
  glow.position.y = 1.2;
  g.add(glow);
  return g;
}

// a simple wooden barrel — original game's O_BARREL
function villageBarrel() {
  const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.28, 0.55, 8), FLAT(0x7a5a34));
  barrel.position.y = 0.28;
  barrel.castShadow = true; barrel.receiveShadow = true;
  return barrel;
}

// one post-and-rail section of the village's perimeter fence — original
// game's O_FENCE line
function fencePost() {
  const g = new THREE.Group();
  const post = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.75, 0.1), FLAT(0x6b5234));
  post.position.y = 0.375;
  post.castShadow = true;
  g.add(post);
  return g;
}

// Spider Woods' two visual-only monster stand-ins (no combat/AI yet).
function spiderMesh() {
  const g = new THREE.Group();
  const body = new THREE.Mesh(new THREE.SphereGeometry(0.28, 7, 6), FLAT(0x241c22));
  body.position.y = 0.3; body.scale.set(1, 0.8, 1.3);
  body.castShadow = true;
  g.add(body);
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.15, 6, 5), FLAT(0x241c22));
  head.position.set(0, 0.32, 0.32);
  g.add(head);
  for (let i = 0; i < 8; i++) {
    const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.4, 3), FLAT(0x15100f));
    const side = i < 4 ? -1 : 1;
    const a = (i % 4) * 0.5 - 0.75;
    leg.position.set(side * 0.3, 0.22, a * 0.3);
    leg.rotation.z = side * 1.0;
    leg.rotation.x = a * 0.3;
    g.add(leg);
  }
  const eyes = new THREE.Mesh(new THREE.SphereGeometry(0.04, 4, 4), new THREE.MeshBasicMaterial({ color: 0xff2a2a }));
  eyes.position.set(0, 0.35, 0.42);
  g.add(eyes);
  return g;
}
function foxMesh() {
  const g = new THREE.Group();
  const body = new THREE.Mesh(new THREE.CapsuleGeometry(0.17, 0.4, 3, 6), FLAT(0xb9542a));
  body.rotation.z = Math.PI / 2; body.position.y = 0.3;
  body.castShadow = true;
  g.add(body);
  const head = new THREE.Mesh(new THREE.ConeGeometry(0.14, 0.3, 5), FLAT(0xb9542a));
  head.rotation.x = Math.PI / 2; head.position.set(0, 0.34, 0.33);
  g.add(head);
  const tail = new THREE.Mesh(new THREE.ConeGeometry(0.1, 0.45, 5), FLAT(0xe8ddd0));
  tail.rotation.x = -Math.PI / 2.4; tail.position.set(0, 0.32, -0.32);
  g.add(tail);
  for (const s of [-1, 1]) for (const f of [-1, 1]) {
    const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.26, 4), FLAT(0x6b3a1e));
    leg.position.set(s * 0.1, 0.13, f * 0.15);
    g.add(leg);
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

  const obstacles = []; // {x,z,radius} circles for player/camera collision

  // --- the ported Dawn Village: real buildings, NPCs and landmarks ---
  const villageGroup = new THREE.Group();

  // built buildings keep their own real w×d footprint (only their center
  // is spread out by toWorld), so we track that footprint here to keep
  // NPCs from ever standing inside one
  const builtBuildings = [];
  for (const b of VILLAGE_BUILDINGS) {
    const { x, z } = toWorld(b.x + b.w / 2, b.y + b.d / 2);
    const mesh = villageBuilding(b);
    mesh.position.set(x, heightAt(x, z), z);
    villageGroup.add(mesh);
    obstacles.push({ x, z, radius: Math.hypot(b.w, b.d) / 2 + 0.3 });
    builtBuildings.push({ x, z, w: b.w, d: b.d });
  }

  for (const n of VILLAGE_NPCS) {
    let { x, z } = toWorld(n.x, n.y);
    ({ x, z } = keepOutsideBuildings(x, z, builtBuildings));
    const mesh = villageNPC(n);
    mesh.position.set(x, heightAt(x, z), z);
    villageGroup.add(mesh);
    obstacles.push({ x, z, radius: 0.55 });
  }

  for (const l of VILLAGE_LANDMARKS) {
    const { x, z } = toWorld(l.x, l.y);
    const { mesh, radius } = landmark(l.kind);
    mesh.position.set(x, heightAt(x, z), z);
    villageGroup.add(mesh);
    obstacles.push({ x, z, radius });
  }

  // torches and barrels — small decor, not worth colliding with, but the
  // camera still shouldn't clip through a barrel
  for (const t of [...VILLAGE_TORCHES, ...VILLAGE_TRAIL_TORCHES, ...FOREST_HUT_TORCHES]) {
    const { x, z } = toWorld(t.x + 0.5, t.y + 0.5);
    const mesh = villageTorch();
    mesh.position.set(x, heightAt(x, z), z);
    villageGroup.add(mesh);
  }
  for (const b of [...VILLAGE_BARRELS, ...FOREST_HUT_BARRELS]) {
    const { x, z } = toWorld(b.x + 0.5, b.y + 0.5);
    const mesh = villageBarrel();
    mesh.position.set(x, heightAt(x, z), z);
    villageGroup.add(mesh);
    obstacles.push({ x, z, radius: 0.35 });
  }

  // the perimeter fence — blocks walking through, like a real fence
  const fenceGroup = new THREE.Group();
  for (const p of VILLAGE_FENCE) {
    const { x, z } = toWorld(p.x + 0.5, p.y + 0.5);
    const mesh = fencePost();
    mesh.position.set(x, heightAt(x, z), z);
    fenceGroup.add(mesh);
    obstacles.push({ x, z, radius: 0.28 });
  }
  villageGroup.add(fenceGroup);

  scene.add(villageGroup);

  // --- scattered wilderness scenery, kept clear of the village & path ---
  const scenery = new THREE.Group();
  for (let i = 0; i < 320; i++) {
    const x = (rng() - 0.5) * WORLD_SIZE * 1.9;
    const z = (rng() - 0.5) * WORLD_SIZE * 1.9;
    if (Math.abs(x) < 2.2) continue; // keep the path clear
    // keep clear of every ported building/NPC/landmark, not just a fixed
    // central radius, so the forest grows right up to the village edge
    // (and around the outlying forester's lodge) without clipping into it
    let blocked = false;
    for (const o of obstacles) {
      if (Math.hypot(x - o.x, z - o.z) < o.radius + 2.2) { blocked = true; break; }
    }
    if (blocked) continue;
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

  // --- Spider Woods: the zone immediately outside the village, out to
  // tile-distance 70 from TOWN (matching the source's ZONES[1]/populate()).
  // Visual-only stand-ins for now; no combat/AI wired up yet.
  const monsterGroup = new THREE.Group();
  const monsterOuterR = SPIDER_WOODS_OUTER_TILES * VILLAGE_SCALE;
  const monsterInnerR = 20; // clears the village/fence footprint
  for (const [kind, info] of Object.entries(SPIDER_WOODS_MONSTERS)) {
    let placed = 0, tries = 0;
    while (placed < info.count && tries < info.count * 60) {
      tries++;
      const ang = rng() * Math.PI * 2;
      const rad = monsterInnerR + rng() * (monsterOuterR - monsterInnerR);
      const x = Math.cos(ang) * rad, z = Math.sin(ang) * rad;
      if (Math.abs(x) > WORLD_SIZE - 3 || Math.abs(z) > WORLD_SIZE - 3) continue;
      let blocked = false;
      for (const o of obstacles) {
        if (Math.hypot(x - o.x, z - o.z) < o.radius + 1.2) { blocked = true; break; }
      }
      if (blocked) continue;
      const mesh = kind === 'spider' ? spiderMesh() : foxMesh();
      mesh.position.set(x, heightAt(x, z), z);
      mesh.rotation.y = rng() * Math.PI * 2;
      monsterGroup.add(mesh);
      obstacles.push({ x, z, radius: 0.35 });
      placed++;
    }
  }
  scene.add(monsterGroup);

  return {
    heightAt,
    bounds: WORLD_SIZE - 2,
    obstacles, // {x,z,radius} circles for player movement collision
    collidableGroups: [scenery, villageGroup], // meshes the camera shouldn't clip through
    start: toWorld(VILLAGE_START_RAW.x, VILLAGE_START_RAW.y), // the real game's START point, same transform as everything else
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
