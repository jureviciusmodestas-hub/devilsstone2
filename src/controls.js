import * as THREE from 'three';

// Authentic WoW-style third-person controller:
// - W/S move forward/back along the character's OWN facing (backpedal is
//   slower, like WoW's backward speed penalty). Q/E always strafe.
// - A/D turn the body in place (tank-style) UNLESS the right mouse button
//   is held, in which case they strafe instead.
// - Holding the right mouse button and dragging ("steering") turns the
//   body itself, quickly and smoothly — the camera just comes along.
// - Holding the left mouse button only orbits the camera (free look)
//   without turning the body; it eases back in behind the character once
//   you start moving again, instead of staying wherever you left it.
// - Holding BOTH mouse buttons auto-runs forward, and so does holding
//   right-click + left-clicking (WoW's "mouse move forward" trick).
export class ThirdPersonController {
  constructor(camera, domElement, target) {
    this.camera = camera;
    this.dom = domElement;
    this.target = target; // THREE.Object3D to follow (character root)

    this.facing = Math.PI;   // the character's own body yaw — source of truth
    this.lookOffset = 0;     // extra yaw from free-look only (left-drag)
    this.pitch = 0.45;
    this.minPitch = 0.04;    // near-level, like WoW's lowest camera angle
    this.maxPitch = 1.48;    // near-overhead bird's-eye, like WoW's highest
    this.distance = 6.5;
    this.minDist = 2.5;
    this.maxDist = 14;

    this.turnRate = 1.9; // rad/s for A/D keyboard turning (steering is faster, mouse-rate)

    this.keys = Object.create(null);
    this.leftDown = false;
    this.rightDown = false;
    this.lastX = 0;
    this.lastY = 0;

    // camera-obstruction avoidance: pull the camera in instead of letting
    // it clip through scenery it's looking out from inside of.
    this.obstacleMeshes = [];
    this._raycaster = new THREE.Raycaster();

    this._bind();
  }

  // the effective camera yaw: the body's own facing, plus any temporary
  // free-look offset from holding the left mouse button
  get yaw() { return this.facing + this.lookOffset; }

  _bind() {
    const dom = this.dom;
    window.addEventListener('keydown', (e) => { this.keys[e.code] = true; });
    window.addEventListener('keyup', (e) => { this.keys[e.code] = false; });

    dom.addEventListener('contextmenu', (e) => e.preventDefault());
    dom.addEventListener('mousedown', (e) => {
      if (e.button === 0) { this.leftDown = true; this.lastX = e.clientX; this.lastY = e.clientY; }
      if (e.button === 2) { this.rightDown = true; this.lastX = e.clientX; this.lastY = e.clientY; }
    });
    window.addEventListener('mouseup', (e) => {
      if (e.button === 0) this.leftDown = false;
      if (e.button === 2) this.rightDown = false;
    });
    window.addEventListener('mousemove', (e) => {
      if (!this.leftDown && !this.rightDown) return;
      const dx = e.clientX - this.lastX, dy = e.clientY - this.lastY;
      this.lastX = e.clientX; this.lastY = e.clientY;
      this.pitch = THREE.MathUtils.clamp(this.pitch - dy * 0.0045, this.minPitch, this.maxPitch);
      if (this.rightDown) {
        // steering: turns the body itself, directly and fast
        this.facing -= dx * 0.0055;
      } else {
        // left-only: free look, body doesn't turn
        this.lookOffset -= dx * 0.0045;
      }
    });
    dom.addEventListener('wheel', (e) => {
      this.distance = THREE.MathUtils.clamp(this.distance + e.deltaY * 0.01, this.minDist, this.maxDist);
    }, { passive: true });

    // basic touch support: one-finger drag behaves like free look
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
        this.lookOffset -= dx * 0.006;
        this.pitch = THREE.MathUtils.clamp(this.pitch - dy * 0.004, this.minPitch, this.maxPitch);
      }
    }, { passive: true });
  }

  setObstacles(meshes) {
    this.obstacleMeshes = meshes || [];
  }

  // Advances keyboard turning + free-look recentering, and returns the
  // world-space move vector (already relative to the body's own facing)
  // plus run/jump state. Call once per frame, before moving the character.
  step(dt) {
    const steering = this.rightDown;

    let fwd = 0, strafe = 0;
    if (this.keys['KeyW'] || this.keys['ArrowUp']) fwd += 1;
    if (this.keys['KeyS'] || this.keys['ArrowDown']) fwd -= 1;
    if (this.keys['KeyE']) strafe += 1;
    if (this.keys['KeyQ']) strafe -= 1;

    if (steering) {
      // right-click held: A/D strafe too, in addition to Q/E
      if (this.keys['KeyD'] || this.keys['ArrowRight']) strafe += 1;
      if (this.keys['KeyA'] || this.keys['ArrowLeft']) strafe -= 1;
    } else {
      // no right-click: A/D turn the body in place (tank-style).
      // facing follows the same sign convention as mouse-steering above:
      // decreasing it turns right, increasing it turns left.
      if (this.keys['KeyD'] || this.keys['ArrowRight']) this.facing -= this.turnRate * dt;
      if (this.keys['KeyA'] || this.keys['ArrowLeft']) this.facing += this.turnRate * dt;
    }

    // WoW's "move with the mouse": holding both buttons (or right-click +
    // a left click) walks you forward without touching the keyboard
    if (this.leftDown && this.rightDown) fwd = 1;

    const moving = fwd !== 0 || strafe !== 0;

    // free-look offset eases back toward 0 (behind the character) once you
    // move, instead of staying wherever you last looked — but holds still
    // while you're standing and just looking around
    if (!this.leftDown) {
      const ease = moving ? 7 : 0.8;
      this.lookOffset -= this.lookOffset * Math.min(1, ease * dt);
    }

    const sinF = Math.sin(this.facing), cosF = Math.cos(this.facing);
    const fwdSigned = fwd < 0 ? fwd * 0.6 : fwd; // backpedal is slower, like WoW
    let moveX = -sinF * fwdSigned + cosF * strafe;
    let moveZ = -cosF * fwdSigned - sinF * strafe;
    const len = Math.hypot(moveX, moveZ);
    if (len > 1) { moveX /= len; moveZ /= len; }

    return {
      moveX, moveZ, moving,
      running: !!this.keys['ShiftLeft'] || !!this.keys['ShiftRight'],
      jumpHeld: !!this.keys['Space'],
    };
  }

  // dt: seconds since last frame, for frame-rate-independent smoothing.
  update(dt = 0.016) {
    const t = this.target;
    const yaw = this.yaw;
    const dir = new THREE.Vector3(
      Math.sin(yaw) * Math.cos(this.pitch),
      Math.sin(this.pitch),
      Math.cos(yaw) * Math.cos(this.pitch)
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
      // required for intersecting Sprites (the name-tag labels) — without
      // this, raycasting against a Sprite throws instead of just skipping it
      this._raycaster.camera = this.camera;
      // name-tag sprites shouldn't themselves block the camera — only solid
      // meshes (buildings, trees, NPC bodies, etc.) should
      const hits = this._raycaster.intersectObjects(this.obstacleMeshes, true)
        .filter((h) => !h.object.isSprite);
      if (hits.length) dist = Math.max(0.6, hits[0].distance - 0.35);
    }

    const camPos = lookAt.clone().add(dir.multiplyScalar(dist));
    this.camera.position.lerp(camPos, 1 - Math.exp(-14 * dt));
    this.camera.lookAt(lookAt);
  }
}
