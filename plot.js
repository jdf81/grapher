// plot.js — Three.js scene manager for surfaces.
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';

export class Plot {
  constructor(canvas) {
    this.canvas = canvas;
    this.renderer = new THREE.WebGLRenderer({
      canvas, antialias: true, alpha: true, powerPreference: 'high-performance',
    });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;

    this.scene = new THREE.Scene();
    this.scene.background = null;

    // Camera
    this.camera = new THREE.PerspectiveCamera(45, 1, 0.1, 1000);
    this.defaultCamPos = new THREE.Vector3(8, 7, 9);
    this.camera.position.copy(this.defaultCamPos);
    this.camera.lookAt(0, 0, 0);

    // Lights
    const hemi = new THREE.HemisphereLight(0xfff2d6, 0x1a1d2a, 0.7);
    this.scene.add(hemi);
    const key = new THREE.DirectionalLight(0xffe0b3, 1.1);
    key.position.set(6, 10, 4);
    this.scene.add(key);
    const fill = new THREE.DirectionalLight(0x6cc7ff, 0.45);
    fill.position.set(-6, 3, -4);
    this.scene.add(fill);

    // Controls (touch-enabled by default in OrbitControls)
    this.controls = new OrbitControls(this.camera, canvas);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.08;
    this.controls.rotateSpeed = 0.85;
    this.controls.zoomSpeed = 0.85;
    this.controls.panSpeed = 0.85;
    this.controls.minDistance = 2;
    this.controls.maxDistance = 80;

    // Groups
    this.axesGroup = new THREE.Group();
    this.gridGroup = new THREE.Group();
    this.surfacesGroup = new THREE.Group();
    this.scene.add(this.axesGroup, this.gridGroup, this.surfacesGroup);

    this.surfaces = new Map(); // id -> { mesh, wire, def }
    this.options = { showAxes: true, showGrid: true, wireframe: false, axisSize: 5 };

    this.buildAxesAndGrid();

    // Resize
    this._resize = this._resize.bind(this);
    window.addEventListener('resize', this._resize);
    this._resize();

    // Animation loop
    this._tick = this._tick.bind(this);
    this.renderer.setAnimationLoop(this._tick);
  }

  _resize() {
    const rect = this.canvas.getBoundingClientRect();
    const w = Math.max(1, Math.floor(rect.width));
    const h = Math.max(1, Math.floor(rect.height));
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
  }

  _tick() {
    this.controls.update();
    this.renderer.render(this.scene, this.camera);
  }

  resetView() {
    this.camera.position.copy(this.defaultCamPos);
    this.controls.target.set(0, 0, 0);
    this.controls.update();
  }

  setOption(key, value) {
    this.options[key] = value;
    if (key === 'showAxes') this.axesGroup.visible = value;
    if (key === 'showGrid') this.gridGroup.visible = value;
    if (key === 'wireframe') {
      for (const s of this.surfaces.values()) {
        s.mesh.material.wireframe = value;
      }
    }
  }

  buildAxesAndGrid() {
    while (this.axesGroup.children.length) this.axesGroup.remove(this.axesGroup.children[0]);
    while (this.gridGroup.children.length) this.gridGroup.remove(this.gridGroup.children[0]);

    const S = this.options.axisSize;

    // Axes (x: amber, y: cyan, z: coral) — using Three's note that y is up in scene,
    // but we map mathematical (x, y) plane to scene (x, z), and z = f(x,y) goes up scene-y.
    const axMat = (hex) => new THREE.LineBasicMaterial({ color: hex, transparent: true, opacity: 0.85 });
    const mk = (a, b, mat) => {
      const g = new THREE.BufferGeometry().setFromPoints([a, b]);
      return new THREE.Line(g, mat);
    };
    this.axesGroup.add(mk(new THREE.Vector3(-S, 0, 0), new THREE.Vector3(S, 0, 0), axMat(0xffb84c))); // X
    this.axesGroup.add(mk(new THREE.Vector3(0, 0, -S), new THREE.Vector3(0, 0, S), axMat(0x6cc7ff))); // Y(math) -> scene Z
    this.axesGroup.add(mk(new THREE.Vector3(0, -S, 0), new THREE.Vector3(0, S, 0), axMat(0xff5c57))); // Z(math) -> scene Y

    // Axis labels as small sprites
    const makeLabel = (text, color) => {
      const c = document.createElement('canvas');
      c.width = 128; c.height = 128;
      const ctx = c.getContext('2d');
      ctx.fillStyle = color;
      ctx.font = 'bold 80px "Fraunces", serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(text, 64, 70);
      const tex = new THREE.CanvasTexture(c);
      tex.colorSpace = THREE.SRGBColorSpace;
      const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: false }));
      sp.scale.set(0.6, 0.6, 0.6);
      return sp;
    };
    const lx = makeLabel('x', '#ffb84c'); lx.position.set(S + 0.45, 0, 0); this.axesGroup.add(lx);
    const ly = makeLabel('y', '#6cc7ff'); ly.position.set(0, 0, S + 0.45); this.axesGroup.add(ly);
    const lz = makeLabel('z', '#ff5c57'); lz.position.set(0, S + 0.45, 0); this.axesGroup.add(lz);

    // Ground grid (on math x-y plane = scene x-z plane)
    const grid = new THREE.GridHelper(S * 2, S * 2, 0x3a3f55, 0x23263a);
    grid.material.transparent = true;
    grid.material.opacity = 0.55;
    this.gridGroup.add(grid);

    this.axesGroup.visible = this.options.showAxes;
    this.gridGroup.visible = this.options.showGrid;
  }

  /**
   * Add or update a surface.
   * def = { id, fn, xMin, xMax, yMin, yMax, res, color, opacity, visible }
   * Returns true on success, false if fn produces no valid data.
   */
  upsertSurface(def) {
    const existing = this.surfaces.get(def.id);
    if (existing) {
      this.surfacesGroup.remove(existing.mesh);
      existing.mesh.geometry.dispose();
      existing.mesh.material.dispose();
    }
    if (!def.visible || !def.fn) {
      this.surfaces.delete(def.id);
      return true;
    }

    const res = Math.max(8, Math.min(180, def.res || 80));
    const geom = this._buildSurfaceGeometry(def, res);
    if (!geom) {
      this.surfaces.delete(def.id);
      return false;
    }

    const material = new THREE.MeshStandardMaterial({
      color: new THREE.Color(def.color || '#ffb84c'),
      metalness: 0.05,
      roughness: 0.55,
      side: THREE.DoubleSide,
      transparent: def.opacity != null && def.opacity < 1,
      opacity: def.opacity ?? 1.0,
      wireframe: !!this.options.wireframe,
      flatShading: false,
    });

    const mesh = new THREE.Mesh(geom, material);
    this.surfacesGroup.add(mesh);
    this.surfaces.set(def.id, { mesh, def });
    return true;
  }

  removeSurface(id) {
    const e = this.surfaces.get(id);
    if (!e) return;
    this.surfacesGroup.remove(e.mesh);
    e.mesh.geometry.dispose();
    e.mesh.material.dispose();
    this.surfaces.delete(id);
  }

  /**
   * Build a triangulated surface for z = fn(x, y) over [xMin, xMax] x [yMin, yMax].
   * Maps math (x, y, z) -> scene (x, z, y) so z is the vertical axis on screen.
   * Skips triangles with NaN/Infinity vertices and clips very steep regions.
   */
  _buildSurfaceGeometry(def, res) {
    const { fn, xMin, xMax, yMin, yMax } = def;
    const nx = res, ny = res;
    const dx = (xMax - xMin) / nx;
    const dy = (yMax - yMin) / ny;

    // sample
    const samples = new Float32Array((nx + 1) * (ny + 1));
    const valid = new Uint8Array((nx + 1) * (ny + 1));
    let zMin = Infinity, zMax = -Infinity, anyValid = false;
    for (let j = 0; j <= ny; j++) {
      for (let i = 0; i <= nx; i++) {
        const x = xMin + i * dx;
        const y = yMin + j * dy;
        let z;
        try { z = fn(x, y); } catch { z = NaN; }
        const idx = j * (nx + 1) + i;
        if (Number.isFinite(z)) {
          samples[idx] = z;
          valid[idx] = 1;
          if (z < zMin) zMin = z;
          if (z > zMax) zMax = z;
          anyValid = true;
        } else {
          samples[idx] = 0;
          valid[idx] = 0;
        }
      }
    }
    if (!anyValid) return null;

    // Clip extreme z to keep view sane (cap at axisSize * 2 magnitude)
    const cap = (this.options.axisSize || 5) * 4;
    for (let k = 0; k < samples.length; k++) {
      if (!valid[k]) continue;
      if (samples[k] > cap) samples[k] = cap;
      if (samples[k] < -cap) samples[k] = -cap;
    }

    // Build vertex positions in scene coords: (x, z_math, y_math)
    const positions = new Float32Array((nx + 1) * (ny + 1) * 3);
    for (let j = 0; j <= ny; j++) {
      for (let i = 0; i <= nx; i++) {
        const idx = j * (nx + 1) + i;
        const xv = xMin + i * dx;
        const yv = yMin + j * dy;
        const zv = samples[idx];
        positions[idx * 3 + 0] = xv;
        positions[idx * 3 + 1] = zv;  // math z -> scene y
        positions[idx * 3 + 2] = yv;  // math y -> scene z
      }
    }

    // Indices: skip quads where any vertex is invalid
    const indices = [];
    for (let j = 0; j < ny; j++) {
      for (let i = 0; i < nx; i++) {
        const a = j * (nx + 1) + i;
        const b = a + 1;
        const c = (j + 1) * (nx + 1) + i;
        const d = c + 1;
        if (!valid[a] || !valid[b] || !valid[c] || !valid[d]) continue;
        indices.push(a, c, b, b, c, d);
      }
    }
    if (indices.length === 0) return null;

    const geom = new THREE.BufferGeometry();
    geom.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geom.setIndex(indices);
    geom.computeVertexNormals();
    geom.computeBoundingSphere();
    return geom;
  }
}
