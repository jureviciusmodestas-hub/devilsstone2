import * as THREE from 'three';

// WoW/Fortnite-style third-person controller:
// - WASD moves the character relative to the camera's current yaw.
// - Holding the right mouse button (or one-finger drag on touch) orbits the
//   camera around the character (yaw + pitch), like a classic MMO camera.
// - Scroll wheel / pinch zooms the follow distance in and out.
// - The character turns to face its movement direction smoothly.
export class ThirdPersonController {
  constructor(camera, domElement, target) {
    this.camera = camera;
    this.dom = domElement;
    this.target = target; // THREE.Object3D to follow (character root)

    this.yaw = Math.PI; // facing toward -Z initially
    this.pitch = 0.45; // radians above horizontal
    this.minPitch = 0.04; // near-level, almost looking at the horizon, like WoW's lowest camera angle
    this.maxPitch = 1.48; // near-overhead bird's-eye, like WoW's highest camera angle
    this.distance = 6.5;
    this.minDist = 2.5;
    this.maxDist = 14;

    this.keys = Object.create(null);
    this.dragging = false;
    this.lastX = 0;
    this.lastY = 0;

    // camera-obstruction avoidance: if scenery sits between the character
    // and where the camera would like to be, pull the camera in instead of
    // letting it clip through (this is what caused the disorienting "spin"
    // when walking toward a hut/tree — the camera was looking out from
    // inside solid, backface-culled geometry).
    this.obstacleMeshes = [];
    this._raycaster = new THREE.Raycaster();

    this._bind();
  }

  _bind() {
    const dom = this.dom;
    window.addEventListener('keydown', (e) => { this.keys[e.code] = true; });
    window.addEventListener('keyup', (e) => { this.keys[e.code] = false; });

    dom.addEventListener('contextmenu', (e) => e.preventDefault());
    dom.addEventListener('mousedown', (e) => {
      if (e.button === 2) { this.dragging = true; this.lastX = e.clientX; this.lastY = e.clientY; }
    });
    window.addEventListener('mouseup', (e) => { if (e.button === 2) this.dragging = false; });
    window.addEventListener('mousemove', (e) => {
      if (!this.dragging) return;
      const dx = e.clientX - this.lastX, dy = e.clientY - this.lastY;
      this.lastX = e.clientX; this.lastY = e.clientY;
      this.yaw -= dx * 0.0045;
      this.pitch = THREE.MathUtils.clamp(this.pitch - dy * 0.0045, this.minPitch, this.maxPitch);
    });
    dom.addEventListener('wheel', (e) => {
      this.distance = THREE.MathUtils.clamp(this.distance + e.deltaY * 0.01, this.minDist, this.maxDist);
    }, { passive: true });

    // basic touch support: one-finger drag orbits
    let touchId = null;
    dom.addEventListener('touchstart', (e) => {
      const t = e.changedTouches[0];
      touchId = t.identifier;
      this.lastX = t.clientX; this.lastY = t.clientY;
    }, { passive: true });
    dom.addEventListener('touchmove', (e) => {
      for (const t of e.changedTouches) {
        if (t.identifier !== touchId) continue;
        const dx = t.clientX - this.lastX, dy = t.clientY - this.lastY;
        this.lastX = t.clientX; this.lastY = t.clientY;
        this.yaw -= dx * 0.006;
        this.pitch = THREE.MathUtils.clamp(this.pitch - dy * 0.004, this.minPitch, this.maxPitch);
      }
    }, { passive: true });
  }

  // returns {moveX, moveZ, running, jump} in camera-relative world space (already normalized)
  getMoveInput() {
    let fwd = 0, right = 0;
    if (this.keys['KeyW'] || this.keys['ArrowUp']) fwd += 1;
    if (this.keys['KeyS'] || this.keys['ArrowDown']) fwd -= 1;
    if (this.keys['KeyD'] || this.keys['ArrowRight']) right += 1;
    if (this.keys['KeyA'] || this.keys['ArrowLeft']) right -= 1;
    const len = Math.hypot(fwd, right) || 1;
    fwd /= len; right /= len;

    const sinY = Math.sin(this.yaw), cosY = Math.cos(this.yaw);
    // camera forward (projected to ground) points toward -sinY, -cosY
    const dirX = -sinY * fwd + cosY * right;
    const dirZ = -cosY * fwd - sinY * right;

    return {
      moveX: dirX,
      moveZ: dirZ,
      moving: fwd !== 0 || right !== 0,
      running: !!this.keys['ShiftLeft'] || !!this.keys['ShiftRight'],
      jumpHeld: !!this.keys['Space'],
    };
  }

  setObstacles(meshes) {
    this.obstacleMeshes = meshes || [];
  }

  // dt: seconds since last frame, for frame-rate-independent smoothing.
  // The camera's yaw/pitch only ever change from the player's own input
  // (drag, wheel) — the character's facing follows the camera, not the
  // other way around, so there's no feedback loop to cause spinning.
  update(dt = 0.016) {
    const t = this.target;
    const dir = new THREE.Vector3(
      Math.sin(this.yaw) * Math.cos(this.pitch),
      Math.sin(this.pitch),
      Math.cos(this.yaw) * Math.cos(this.pitch)
    );
    const lookAt = t.position.clone().add(new THREE.Vector3(0, 1.4, 0));

    // shrink the distance if something solid sits between the character
    // and the ideal camera spot, so the camera never ends up looking out
    // from inside a tree/hut
    let dist = this.distance;
    if (this.obstacleMeshes.length) {
      this._raycaster.set(lookAt, dir);
      this._raycaster.far = this.distance;
      this._raycaster.near = 0.1;
      const hits = this._raycaster.intersectObjects(this.obstacleMeshes, true);
      if (hits.length) dist = Math.max(0.6, hits[0].distance - 0.35);
    }

    const camPos = lookAt.clone().add(dir.multiplyScalar(dist));
    this.camera.position.lerp(camPos, 1 - Math.exp(-14 * dt));
    this.camera.lookAt(lookAt);
  }
}
