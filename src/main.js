import * as THREE from 'three';
import { buildWorld, buildSky } from './world.js';
import { buildCharacter, animateCharacter } from './character.js';
import { ThirdPersonController } from './controls.js';

const appEl = document.getElementById('app');
const loadingEl = document.getElementById('loading');

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(60, innerWidth / innerHeight, 0.1, 400);

const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.setSize(innerWidth, innerHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.outputColorSpace = THREE.SRGBColorSpace;
appEl.appendChild(renderer.domElement);

buildSky(scene, renderer);
const world = buildWorld(scene);

const { root: playerRoot, parts } = buildCharacter({});
playerRoot.position.set(world.start.x, world.heightAt(world.start.x, world.start.z), world.start.z);
scene.add(playerRoot);

const controller = new ThirdPersonController(camera, renderer.domElement, playerRoot);
controller.setObstacles(world.collidableGroups);

// --- simple movement/physics state ---
const state = {
  velY: 0,
  grounded: true,
};
const GRAVITY = -22;
const JUMP_V = 8.2;
const WALK_SPEED = 3.3;
const RUN_SPEED = 6.4;

let last = performance.now();
let clockT = 0;

function animate(now) {
  requestAnimationFrame(animate);
  const dt = Math.min((now - last) / 1000, 0.05);
  last = now;
  clockT += dt;

  const input = controller.step(dt);
  const speed = input.running ? RUN_SPEED : WALK_SPEED;

  // horizontal movement
  const dx = input.moveX * speed * dt;
  const dz = input.moveZ * speed * dt;
  let nx = playerRoot.position.x + dx;
  let nz = playerRoot.position.z + dz;
  nx = THREE.MathUtils.clamp(nx, -world.bounds, world.bounds);
  nz = THREE.MathUtils.clamp(nz, -world.bounds, world.bounds);

  // simple circle-vs-circle collision so you can't walk straight through
  // a tree/rock/hut/well — push back out along the obstacle's edge instead
  const PLAYER_R = 0.4;
  for (const o of world.obstacles) {
    const odx = nx - o.x, odz = nz - o.z;
    const minDist = o.radius + PLAYER_R;
    const d = Math.hypot(odx, odz);
    if (d > 0 && d < minDist) {
      const push = minDist - d;
      nx += (odx / d) * push;
      nz += (odz / d) * push;
    }
  }

  playerRoot.position.x = nx;
  playerRoot.position.z = nz;

  // The body's facing is owned by the controller now (turned by A/D or by
  // right-click steering) — just apply it to the mesh each frame.
  playerRoot.rotation.y = controller.facing;

  // vertical: gravity + jump, following terrain height
  const groundY = world.heightAt(playerRoot.position.x, playerRoot.position.z);
  if (state.grounded && input.jumpHeld) {
    state.velY = JUMP_V;
    state.grounded = false;
  }
  state.velY += GRAVITY * dt;
  let ny = playerRoot.position.y + state.velY * dt;
  if (ny <= groundY) {
    ny = groundY;
    state.velY = 0;
    state.grounded = true;
  }
  playerRoot.position.y = ny;

  const moveSpeed01 = input.moving ? (input.running ? 1.3 : 0.75) : 0;
  animateCharacter(parts, moveSpeed01, clockT, !state.grounded);

  controller.update(dt);
  renderer.render(scene, camera);
}

window.addEventListener('resize', () => {
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(innerWidth, innerHeight);
});

// fade out the loading overlay once the first frame is ready
requestAnimationFrame(() => {
  loadingEl.style.opacity = '0';
  setTimeout(() => loadingEl.remove(), 500);
});

requestAnimationFrame(animate);
