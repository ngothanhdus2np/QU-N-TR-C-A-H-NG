// Cảnh 3D cho trang Sơ đồ kệ. Lớp thuần three.js (không React) để dễ quản lý vòng đời:
// ShelfMapPage tạo 1 lần khi mount, gọi setInventory() khi dữ liệu đổi, focusShelf()/showOverview()
// khi người dùng chọn kệ, và dispose() khi rời trang.

import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import {
  DecorDef,
  SHELF_LAYOUT_ORIGIN,
  STORE_DECOR,
  STORE_FLOOR,
  STORE_SHELVES,
  STORE_WALLS,
  STORE_YARD,
  ShelfDef,
} from '../../constants/shelfLayout';
import type { ShelfInventory, ShelfSideInventory, SideKey, SideLevel, StoreShelfInventory } from '../../src/lib/shelfMap';

export const LEVEL_HEX: Record<SideLevel, string> = {
  ok: '#2faa63',
  warn: '#efb12a',
  bad: '#e3484b',
  qty: '#7f9cc4',
  empty: '#c9ced5',
};

const FONT = '"Inter", system-ui, -apple-system, "Segoe UI", sans-serif';
const BRAND_RED = 0xe63329;

const { x: OX, y: OY, pxPerUnit: S } = SHELF_LAYOUT_ORIGIN;
const wx = (x: number) => (x - OX) / S;
const wz = (y: number) => (y - OY) / S;
function rinfo(r: [number, number, number, number]) {
  return { cx: wx((r[0] + r[2]) / 2), cz: wz((r[1] + r[3]) / 2), sx: (r[2] - r[0]) / S, sz: (r[3] - r[1]) / S };
}

/** PRNG cố định để bố trí "hàng mẫu" trên kệ không nhảy lung tung mỗi lần vẽ lại */
function mulberry32(seed: number) {
  let a = seed;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
function hashStr(s: string) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return h >>> 0;
}

interface ShelfBox {
  cx: number;
  cz: number;
  sx: number;
  sz: number;
  h: number;
}

interface CameraView {
  p: THREE.Vector3;
  t: THREE.Vector3;
}

export interface ShelfMapSceneOptions {
  onPick: (shelfId: string) => void;
  onHover: (shelfId: string | null, clientX: number, clientY: number) => void;
}

/** Màu tình trạng hiển thị cho mặt A/B của kệ (kệ một mặt: 1 phần tử). */
export function capLevels(inv: ShelfInventory | undefined, def: ShelfDef): SideLevel[] {
  if (!inv) return def.kind === 'gondola' ? ['empty', 'empty'] : ['empty'];
  if (def.kind !== 'gondola') return [inv.sides.X?.summary.level || 'empty'];
  const a = inv.sides.A?.summary.level || 'empty';
  const b = inv.sides.B?.summary.level || 'empty';
  const x = inv.sides.X?.summary.level;
  if (a === 'empty' && b === 'empty' && x) return [x, x];
  return [a, b];
}

export class ShelfMapScene {
  private renderer: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private camera = new THREE.PerspectiveCamera(40, 1, 0.5, 600);
  private controls: OrbitControls;
  private dynamic = new THREE.Group();
  private hits: THREE.Mesh[] = [];
  private boxes = new Map<string, ShelfBox>();
  /** Nhóm chứa toàn bộ hình của từng kệ — để ẩn kệ đang che khi zoom vào một kệ */
  private roots = new Map<string, THREE.Group>();
  /** Đồ trang trí gắn với kệ (gương soi ở đầu kệ) — ẩn/hiện cùng kệ */
  private attachments = new Map<string, THREE.Object3D[]>();
  private tmpRay = new THREE.Ray();
  private tmpBox = new THREE.Box3();
  private tmpHit = new THREE.Vector3();
  private selPlane: THREE.Mesh;
  private selEdges: THREE.LineSegments;
  private selMat: THREE.MeshBasicMaterial;
  private anim: { p0: THREE.Vector3; t0: THREE.Vector3; p1: THREE.Vector3; t1: THREE.Vector3; start: number; dur: number } | null = null;
  private resizeObs: ResizeObserver;
  private down: { x: number; y: number; t: number } | null = null;
  private raycaster = new THREE.Raycaster();
  private pointer = new THREE.Vector2();
  private current: { id: string; side: SideKey } | null = null;
  private lastAspect = 1;
  private reduceMotion = false;
  private disposed = false;
  private shared = {
    box: new THREE.BoxGeometry(1, 1, 1),
    body: new THREE.MeshStandardMaterial({ color: 0xf3f4f5, roughness: 0.75 }),
    board: new THREE.MeshStandardMaterial({ color: 0xfafafa, roughness: 0.6 }),
    mesh: new THREE.MeshStandardMaterial({ color: 0xdfe2e6, roughness: 0.9 }),
    post: new THREE.MeshStandardMaterial({ color: 0xe9ebee, roughness: 0.5, metalness: 0.2 }),
    dark: new THREE.MeshStandardMaterial({ color: 0x3a3f47, roughness: 0.8 }),
    red: new THREE.MeshStandardMaterial({ color: 0xd8343a, roughness: 0.6 }),
    gold: new THREE.MeshStandardMaterial({ color: 0xd8b04a, roughness: 0.4, metalness: 0.4 }),
    mirror: new THREE.MeshStandardMaterial({ color: 0xcfe3ee, roughness: 0.12, metalness: 0.6 }),
    wall: new THREE.MeshStandardMaterial({ color: 0xc3c8cf, roughness: 0.9 }),
    hit: new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false }),
    item: new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.7 }),
  };

  constructor(
    private container: HTMLElement,
    private opts: ShelfMapSceneOptions
  ) {
    this.reduceMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
    this.renderer = new THREE.WebGLRenderer({ antialias: true });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    const canvas = this.renderer.domElement;
    canvas.style.display = 'block';
    canvas.style.width = '100%';
    canvas.style.height = '100%';
    canvas.style.touchAction = 'none';
    canvas.setAttribute('aria-label', 'Sơ đồ 3D các kệ trong cửa hàng');
    container.appendChild(canvas);

    this.scene.background = new THREE.Color('#e6eaee');
    this.controls = new OrbitControls(this.camera, canvas);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.09;
    this.controls.maxPolarAngle = 1.42;
    this.controls.minDistance = 5;
    this.controls.maxDistance = 240;
    this.controls.screenSpacePanning = false;
    this.controls.addEventListener('start', () => {
      this.anim = null;
    });

    this.scene.add(new THREE.HemisphereLight(0xffffff, 0x8a8f99, 1.9));
    const sun = new THREE.DirectionalLight(0xffffff, 2.1);
    sun.position.set(28, 70, 46);
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    Object.assign(sun.shadow.camera, { left: -50, right: 50, top: 45, bottom: -45, near: 10, far: 200 });
    sun.shadow.bias = -0.0006;
    this.scene.add(sun);
    this.scene.add(new THREE.AmbientLight(0xffffff, 0.45));

    this.buildStatic();
    this.scene.add(this.dynamic);

    this.selMat = new THREE.MeshBasicMaterial({ color: BRAND_RED, transparent: true, opacity: 0.28, depthWrite: false });
    this.selPlane = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), this.selMat);
    this.selPlane.rotation.x = -Math.PI / 2;
    this.selPlane.visible = false;
    this.scene.add(this.selPlane);
    this.selEdges = new THREE.LineSegments(
      new THREE.EdgesGeometry(new THREE.BoxGeometry(1, 1, 1)),
      new THREE.LineBasicMaterial({ color: BRAND_RED })
    );
    this.selEdges.visible = false;
    this.scene.add(this.selEdges);

    canvas.addEventListener('pointerdown', this.onPointerDown);
    canvas.addEventListener('pointerup', this.onPointerUp);
    canvas.addEventListener('pointermove', this.onPointerMove);
    canvas.addEventListener('pointerleave', this.onPointerLeave);

    this.resizeObs = new ResizeObserver(() => this.resize());
    this.resizeObs.observe(container);
    this.resize();
    this.applyView(this.overviewView(), true);
    this.lastAspect = this.camera.aspect;
    this.renderer.setAnimationLoop(this.tick);
  }

  /* ───────────── API ───────────── */

  setInventory(inv: StoreShelfInventory, shelves: ShelfDef[]) {
    this.clearDynamic();
    for (const def of shelves) {
      const shelfInv = inv.shelves[def.id];
      const rand = mulberry32(hashStr(def.id));
      const root = new THREE.Group();
      root.name = def.id;
      this.dynamic.add(root);
      this.roots.set(def.id, root);
      const instances: { m: THREE.Matrix4; c: THREE.Color }[] = [];
      const box =
        def.kind === 'hang'
          ? this.buildHang(def, shelfInv, rand, instances, root)
          : def.kind === 'bin'
            ? this.buildBin(def, shelfInv, rand, instances, root)
            : def.kind === 'cab'
              ? this.buildCab(def, shelfInv, rand, instances, root)
              : this.buildShelf(def, shelfInv, rand, instances, root);
      this.boxes.set(def.id, box);
      if (instances.length) {
        const items = new THREE.InstancedMesh(this.shared.box, this.shared.item, instances.length);
        instances.forEach((it, i) => {
          items.setMatrixAt(i, it.m);
          items.setColorAt(i, it.c);
        });
        items.instanceMatrix.needsUpdate = true;
        if (items.instanceColor) items.instanceColor.needsUpdate = true;
        items.castShadow = true;
        items.receiveShadow = true;
        root.add(items);
      }
      const hit = new THREE.Mesh(this.shared.box, this.shared.hit);
      hit.scale.set(box.sx + 0.3, box.h + 0.6, box.sz + 0.3);
      hit.position.set(box.cx, (box.h + 0.6) / 2, box.cz);
      hit.userData.id = def.id;
      this.dynamic.add(hit);
      this.hits.push(hit);
    }
    if (this.current) this.placeSelection(this.current.id);
  }

  focusShelf(id: string, side: SideKey, def: ShelfDef) {
    this.current = { id, side };
    this.placeSelection(id);
    this.applyView(this.shelfView(def, side), false);
  }

  showOverview() {
    this.current = null;
    this.selPlane.visible = false;
    this.selEdges.visible = false;
    this.roots.forEach(r => (r.visible = true));
    this.attachments.forEach(list => list.forEach(a => (a.visible = true)));
    this.applyView(this.overviewView(), false);
  }

  dispose() {
    this.disposed = true;
    this.renderer.setAnimationLoop(null);
    this.resizeObs.disconnect();
    const canvas = this.renderer.domElement;
    canvas.removeEventListener('pointerdown', this.onPointerDown);
    canvas.removeEventListener('pointerup', this.onPointerUp);
    canvas.removeEventListener('pointermove', this.onPointerMove);
    canvas.removeEventListener('pointerleave', this.onPointerLeave);
    this.controls.dispose();
    this.scene.traverse(obj => {
      const mesh = obj as THREE.Mesh;
      if (mesh.geometry) mesh.geometry.dispose();
      const mat = mesh.material as THREE.Material | THREE.Material[] | undefined;
      const mats = Array.isArray(mat) ? mat : mat ? [mat] : [];
      mats.forEach(m => {
        const map = (m as THREE.MeshStandardMaterial).map;
        if (map) map.dispose();
        m.dispose();
      });
    });
    this.renderer.dispose();
    canvas.remove();
  }

  /* ───────────── Vòng lặp & camera ───────────── */

  private tick = (now: number) => {
    if (this.disposed) return;
    if (this.anim) {
      const t = Math.min(1, (now - this.anim.start) / this.anim.dur);
      const k = t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
      this.camera.position.lerpVectors(this.anim.p0, this.anim.p1, k);
      this.controls.target.lerpVectors(this.anim.t0, this.anim.t1, k);
      if (t >= 1) this.anim = null;
    }
    if (Math.abs(this.camera.aspect - this.lastAspect) > 0.15 && !this.anim) {
      this.lastAspect = this.camera.aspect;
      const def = this.current ? this.currentDef : null;
      this.applyView(def && this.current ? this.shelfView(def, this.current.side) : this.overviewView(), true);
    }
    this.controls.update();
    if (this.current && this.currentDef) this.updateOcclusion(this.currentDef, this.current.side);
    if (this.selPlane.visible) this.selMat.opacity = 0.18 + 0.14 * (0.5 + 0.5 * Math.sin(now / 320));
    this.renderer.render(this.scene, this.camera);
  };

  private currentDef: ShelfDef | null = null;

  private resize() {
    const w = this.container.clientWidth;
    const h = this.container.clientHeight;
    if (!w || !h) return;
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
  }

  private overviewView(): CameraView {
    const cam = this.camera;
    const polar = cam.aspect < 1 ? 0.5 : 0.78;
    const t = new THREE.Vector3(0, 0, -3);
    const dir = new THREE.Vector3(0, Math.cos(polar), Math.sin(polar));
    // Tìm khoảng cách nhỏ nhất để cả cửa hàng (kể cả sân) nằm gọn trong khung hình
    const corners: THREE.Vector3[] = [];
    for (const x of [-40, 40]) for (const z of [-40, 30]) for (const y of [0, 7.5]) corners.push(new THREE.Vector3(x, y, z));
    const probe = cam.clone();
    let dist = 30;
    for (; dist < 400; dist += 2) {
      probe.position.copy(t).addScaledVector(dir, dist);
      probe.lookAt(t);
      probe.updateMatrixWorld(true);
      probe.updateProjectionMatrix();
      const fits = corners.every(c => {
        const v = c.clone().project(probe);
        return Math.abs(v.x) <= 0.96 && Math.abs(v.y) <= 0.94;
      });
      if (fits) break;
    }
    return { t, p: t.clone().addScaledVector(dir, dist) };
  }

  private shelfView(def: ShelfDef, side: SideKey): CameraView {
    this.currentDef = def;
    const b = this.boxes.get(def.id) || { ...rinfo(def.rect), h: 6 };
    const n = new THREE.Vector3(def.normal[0], 0, def.normal[1]);
    if (def.kind === 'gondola' && side === 'B') n.negate();
    const len = Math.max(b.sx, b.sz);
    const tan = new THREE.Vector3(-n.z, 0, n.x);
    if (def.kind === 'bin') {
      const d = len * 0.55 + 7;
      return {
        t: new THREE.Vector3(b.cx, 0.8, b.cz),
        p: new THREE.Vector3(b.cx, 0, b.cz).addScaledVector(n, d * 0.55).add(new THREE.Vector3(0, d * 0.95, 0)),
      };
    }
    const portrait = this.camera.aspect < 1;
    const dist = Math.min(38, (len * 0.62 + 5) * (portrait ? 1.55 : 1.2));
    const t = new THREE.Vector3(b.cx, b.h * 0.46, b.cz);
    const p = t
      .clone()
      .addScaledVector(n, dist)
      .addScaledVector(tan, len * 0.18)
      .add(new THREE.Vector3(0, b.h * 0.55 + 1.5, 0));
    return { t, p };
  }

  private applyView(v: CameraView, instant: boolean) {
    if (instant || this.reduceMotion) {
      this.camera.position.copy(v.p);
      this.controls.target.copy(v.t);
      this.controls.update();
      this.anim = null;
      return;
    }
    this.anim = {
      p0: this.camera.position.clone(),
      t0: this.controls.target.clone(),
      p1: v.p,
      t1: v.t,
      start: performance.now(),
      dur: 950,
    };
  }

  /**
   * Kệ đôi đặt sát nhau nên khi nhìn một mặt kệ, kệ bên cạnh che mất.
   * Mỗi khung hình: bắn tia từ camera tới vài điểm trên mặt kệ đang xem, kệ nào cắt tia thì ẩn.
   */
  private updateOcclusion(def: ShelfDef, side: SideKey) {
    const b = this.boxes.get(def.id);
    if (!b) return;
    const n = new THREE.Vector3(def.normal[0], 0, def.normal[1]);
    if (def.kind === 'gondola' && side === 'B') n.negate();
    const tan = new THREE.Vector3(-n.z, 0, n.x);
    const halfDepth = (Math.abs(n.x) > 0 ? b.sx : b.sz) / 2;
    const halfLen = (Math.abs(n.x) > 0 ? b.sz : b.sx) / 2;
    const cam = this.camera.position;
    const points: THREE.Vector3[] = [];
    for (const y of [0.8, b.h * 0.5, b.h * 0.9]) {
      for (const off of [-0.8, 0, 0.8]) {
        points.push(new THREE.Vector3(b.cx, y, b.cz).addScaledVector(n, halfDepth).addScaledVector(tan, off * halfLen));
      }
    }
    this.roots.forEach((root, id) => {
      if (id === def.id) {
        root.visible = true;
        return;
      }
      const o = this.boxes.get(id);
      if (!o) return;
      // Cắt lớp theo mặt bằng: kệ nào nằm giữa camera và mặt kệ đang xem (nhìn từ trên xuống),
      // hoặc nằm ngay dưới camera, thì ẩn đi — kể cả khi thấp hơn tia nhìn, vì nó chắn tiền cảnh.
      this.tmpBox.min.set(o.cx - o.sx / 2 - 0.4, -1, o.cz - o.sz / 2 - 0.4);
      this.tmpBox.max.set(o.cx + o.sx / 2 + 0.4, 1, o.cz + o.sz / 2 + 0.4);
      const flatCam = this.tmpHit.set(cam.x, 0, cam.z);
      let blocks =
        flatCam.x > this.tmpBox.min.x - 1.6 &&
        flatCam.x < this.tmpBox.max.x + 1.6 &&
        flatCam.z > this.tmpBox.min.z - 1.6 &&
        flatCam.z < this.tmpBox.max.z + 1.6;
      for (let i = 0; !blocks && i < points.length; i++) {
        const target = new THREE.Vector3(points[i].x, 0, points[i].z);
        const dist = flatCam.distanceTo(target);
        if (dist < 0.01) continue;
        this.tmpRay.origin.copy(flatCam);
        this.tmpRay.direction.subVectors(target, flatCam).normalize();
        const hitPoint = new THREE.Vector3();
        const hit = this.tmpRay.intersectBox(this.tmpBox, hitPoint);
        if (hit && flatCam.distanceTo(hitPoint) < dist - 0.05) blocks = true;
      }
      root.visible = !blocks;
      this.attachments.get(id)?.forEach(a => (a.visible = !blocks));
    });
  }

  private placeSelection(id: string) {
    const b = this.boxes.get(id);
    if (!b) return;
    this.selPlane.visible = true;
    this.selEdges.visible = true;
    this.selPlane.scale.set(b.sx + 1.2, b.sz + 1.2, 1);
    this.selPlane.position.set(b.cx, 0.03, b.cz);
    this.selEdges.scale.set(b.sx + 0.35, b.h + 0.3, b.sz + 0.35);
    this.selEdges.position.set(b.cx, (b.h + 0.3) / 2, b.cz);
  }

  /* ───────────── Chạm / rê chuột ───────────── */

  private pickAt(clientX: number, clientY: number): string | null {
    const r = this.renderer.domElement.getBoundingClientRect();
    this.pointer.set(((clientX - r.left) / r.width) * 2 - 1, -((clientY - r.top) / r.height) * 2 + 1);
    this.raycaster.setFromCamera(this.pointer, this.camera);
    const visibleHits = this.hits.filter(h => this.roots.get(h.userData.id as string)?.visible !== false);
    const hit = this.raycaster.intersectObjects(visibleHits, false)[0];
    return hit ? (hit.object.userData.id as string) : null;
  }

  private onPointerDown = (e: PointerEvent) => {
    this.down = { x: e.clientX, y: e.clientY, t: performance.now() };
  };

  private onPointerUp = (e: PointerEvent) => {
    if (!this.down) return;
    const moved = Math.hypot(e.clientX - this.down.x, e.clientY - this.down.y);
    const dt = performance.now() - this.down.t;
    this.down = null;
    if (moved < 7 && dt < 500) {
      const id = this.pickAt(e.clientX, e.clientY);
      if (id) this.opts.onPick(id);
    }
  };

  private onPointerMove = (e: PointerEvent) => {
    if (e.pointerType !== 'mouse' || e.buttons) return;
    const id = this.pickAt(e.clientX, e.clientY);
    this.renderer.domElement.style.cursor = id ? 'pointer' : 'grab';
    this.opts.onHover(id, e.clientX, e.clientY);
  };

  private onPointerLeave = () => this.opts.onHover(null, 0, 0);

  /* ───────────── Dựng hình ───────────── */

  private boxMesh(w: number, h: number, d: number, mat: THREE.Material, x: number, y: number, z: number, parent: THREE.Object3D, shadow = true) {
    const m = new THREE.Mesh(this.shared.box, mat);
    m.scale.set(w, h, d);
    m.position.set(x, y, z);
    m.castShadow = shadow;
    m.receiveShadow = true;
    parent.add(m);
    return m;
  }

  private canvasTexture(cv: HTMLCanvasElement) {
    const t = new THREE.CanvasTexture(cv);
    t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = this.renderer.capabilities.getMaxAnisotropy();
    return t;
  }

  private textPlane(
    text: string,
    cx: number,
    cz: number,
    sx: number,
    sz: number,
    y: number,
    parent: THREE.Object3D,
    opts: { bg?: string; color?: string; size?: number; alpha?: number } = {}
  ) {
    const sc = Math.min(60, 1000 / Math.max(sx, sz));
    const cw = Math.max(64, Math.round(sx * sc));
    const ch = Math.max(40, Math.round(sz * sc));
    const cv = document.createElement('canvas');
    cv.width = cw;
    cv.height = ch;
    const c = cv.getContext('2d')!;
    if (opts.bg) {
      c.fillStyle = opts.bg;
      c.fillRect(0, 0, cw, ch);
    }
    let fs = opts.size ? opts.size * sc : Math.min(cw, ch) * 0.4;
    c.font = `800 ${fs}px ${FONT}`;
    const tw = c.measureText(text).width;
    let rot = false;
    if (tw > cw * 0.9) {
      if (ch > cw * 1.3) {
        rot = true;
        fs = Math.min(fs, (fs * ch * 0.85) / tw, cw * 0.6);
      } else fs = (fs * cw * 0.9) / tw;
    }
    c.font = `800 ${fs}px ${FONT}`;
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.save();
    c.translate(cw / 2, ch / 2);
    if (rot) c.rotate(-Math.PI / 2);
    c.fillStyle = opts.color || '#1b1d22';
    c.globalAlpha = opts.alpha ?? 1;
    c.fillText(text, 0, 0);
    c.restore();
    const mat = new THREE.MeshBasicMaterial({ map: this.canvasTexture(cv), transparent: !opts.bg, depthWrite: !!opts.bg });
    const p = new THREE.Mesh(new THREE.PlaneGeometry(sx, sz), mat);
    p.rotation.x = -Math.PI / 2;
    p.position.set(cx, y, cz);
    parent.add(p);
    return p;
  }

  private capPlane(def: ShelfDef, levels: SideLevel[], cx: number, cz: number, sx: number, sz: number, y: number, root: THREE.Group) {
    const sc = Math.min(72, 1100 / Math.max(sx, sz));
    const cw = Math.max(64, Math.round(sx * sc));
    const ch = Math.max(48, Math.round(sz * sc));
    const cv = document.createElement('canvas');
    cv.width = cw;
    cv.height = ch;
    const c = cv.getContext('2d')!;
    const pad = Math.max(3, Math.min(cw, ch) * 0.05);
    const rrect = (x: number, yy: number, w: number, h: number, r: number) => {
      c.beginPath();
      c.moveTo(x + r, yy);
      c.arcTo(x + w, yy, x + w, yy + h, r);
      c.arcTo(x + w, yy + h, x, yy + h, r);
      c.arcTo(x, yy + h, x, yy, r);
      c.arcTo(x, yy, x + w, yy, r);
      c.closePath();
    };
    c.fillStyle = '#f4f5f6';
    c.fillRect(0, 0, cw, ch);
    c.globalAlpha = 0.92;
    const two = def.kind === 'gondola';
    // Mặt A nằm phía `normal` (âm x = bên trái)
    const leftIsA = def.normal[0] < 0;
    if (two) {
      const hw = (cw - pad * 3) / 2;
      c.fillStyle = LEVEL_HEX[leftIsA ? levels[0] : levels[1]];
      rrect(pad, pad, hw, ch - pad * 2, pad * 1.5);
      c.fill();
      c.fillStyle = LEVEL_HEX[leftIsA ? levels[1] : levels[0]];
      rrect(pad * 2 + hw, pad, hw, ch - pad * 2, pad * 1.5);
      c.fill();
    } else {
      c.fillStyle = LEVEL_HEX[levels[0]];
      rrect(pad, pad, cw - pad * 2, ch - pad * 2, pad * 1.5);
      c.fill();
    }
    c.globalAlpha = 1;
    if (def.warn) {
      c.save();
      rrect(pad, pad, cw - pad * 2, ch - pad * 2, pad * 1.5);
      c.clip();
      c.strokeStyle = 'rgba(230,51,41,.55)';
      c.lineWidth = Math.max(4, ch * 0.08);
      for (let x = -ch; x < cw + ch; x += ch * 0.35) {
        c.beginPath();
        c.moveTo(x, ch);
        c.lineTo(x + ch, 0);
        c.stroke();
      }
      c.restore();
    }
    const label = def.short;
    let fs = Math.min(cw, ch) * 0.62;
    let rot = false;
    c.font = `800 ${fs}px ${FONT}`;
    const tw = c.measureText(label).width;
    if (tw > cw * 0.86) {
      if (ch > cw * 1.3) {
        rot = true;
        fs = Math.min(cw * 0.7, (fs * (ch * 0.82)) / tw);
      } else fs = (fs * (cw * 0.86)) / tw;
    }
    c.font = `800 ${fs}px ${FONT}`;
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.save();
    c.translate(cw / 2, ch / 2 + fs * 0.04);
    if (rot) c.rotate(-Math.PI / 2);
    c.lineJoin = 'round';
    c.lineWidth = fs * 0.09;
    c.strokeStyle = 'rgba(20,22,26,.30)';
    c.strokeText(label, 0, 0);
    c.fillStyle = '#ffffff';
    c.fillText(label, 0, 0);
    c.restore();
    if (two) {
      const f2 = Math.min(cw, ch) * 0.15;
      c.font = `800 ${f2}px ${FONT}`;
      c.fillStyle = 'rgba(255,255,255,.95)';
      c.fillText(leftIsA ? 'A' : 'B', cw * 0.25 + pad / 2, ch - pad - f2 * 0.7);
      c.fillText(leftIsA ? 'B' : 'A', cw * 0.75 - pad / 2, ch - pad - f2 * 0.7);
    }
    const mat = new THREE.MeshStandardMaterial({ map: this.canvasTexture(cv), roughness: 0.85 });
    const p = new THREE.Mesh(new THREE.PlaneGeometry(sx, sz), mat);
    p.rotation.x = -Math.PI / 2;
    p.position.set(cx, y, cz);
    p.receiveShadow = true;
    root.add(p);
  }

  private frameFor(def: ShelfDef, root: THREE.Group) {
    const { cx, cz, sx, sz } = rinfo(def.rect);
    const n = def.normal;
    const L = n[0] !== 0 ? sz : sx;
    const D = n[0] !== 0 ? sx : sz;
    const g = new THREE.Group();
    g.position.set(cx, 0, cz);
    g.rotation.y = Math.atan2(n[0], n[1]);
    root.add(g);
    g.updateMatrixWorld(true);
    return { g, cx, cz, sx, sz, L, D };
  }

  private addItem(
    out: { m: THREE.Matrix4; c: THREE.Color }[],
    group: THREE.Object3D,
    pos: [number, number, number],
    size: [number, number, number],
    hex: string,
    rot?: [number, number, number]
  ) {
    const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(...(rot || [0, 0, 0])));
    const m = new THREE.Matrix4().compose(new THREE.Vector3(...pos), q, new THREE.Vector3(...size));
    m.premultiply(group.matrixWorld);
    out.push({ m, c: new THREE.Color(hex) });
  }

  /** Bốc màu theo số lượng thật của từng màu trên mặt kệ */
  private colorPicker(side: ShelfSideInventory | undefined, rand: () => number) {
    const pool: { hex: string; w: number }[] = [];
    let total = 0;
    side?.models.forEach(m =>
      m.colors.forEach(c => {
        if (c.qty > 0) {
          pool.push({ hex: c.hex, w: c.qty });
          total += c.qty;
        }
      })
    );
    return () => {
      if (!total) return '#9aa0a8';
      let r = rand() * total;
      for (const p of pool) {
        r -= p.w;
        if (r <= 0) return p.hex;
      }
      return pool[pool.length - 1].hex;
    };
  }

  private fillRatio(side: ShelfSideInventory | undefined, perCode: number) {
    if (!side || !side.summary.ma) return 0;
    return Math.min(1, side.summary.pairs / (side.summary.ma * perCode)) * 0.85 + 0.05;
  }

  private buildShelf(
    def: ShelfDef,
    inv: ShelfInventory | undefined,
    rand: () => number,
    out: { m: THREE.Matrix4; c: THREE.Color }[],
    root: THREE.Group
  ): ShelfBox {
    const sh = this.shared;
    const H = def.height || (def.kind === 'wall' ? 7.4 : 6.4);
    const { g, cx, cz, sx, sz, L, D } = this.frameFor(def, root);
    const two = def.kind === 'gondola';
    this.boxMesh(L, 0.35, D, sh.body, 0, 0.175, 0, g);
    const spineZ = two ? 0 : -D / 2 + 0.08;
    this.boxMesh(L - 0.2, H - 0.35, 0.1, sh.mesh, 0, (H + 0.35) / 2, spineZ, g);
    [-1, 1].forEach(sg => this.boxMesh(0.16, H, 0.22, sh.post, sg * (L / 2 - 0.08), H / 2, spineZ, g));
    const step = (H - 1.0) / 4;
    const levels = capLevels(inv, def);
    const sideInvs: (ShelfSideInventory | undefined)[] = two
      ? (() => {
          const a = inv?.sides.A;
          const b = inv?.sides.B;
          const x = inv?.sides.X;
          if (!a?.models.length && !b?.models.length && x) return [x, x];
          return [a, b];
        })()
      : [inv?.sides.X];
    const sides: [number, number][] = two
      ? [
          [0, 1],
          [1, -1],
        ]
      : [[0, 1]];
    sides.forEach(([si, dir]) => {
      const side = sideInvs[si];
      const zStart = two ? 0.07 : spineZ + 0.06;
      const dd = (two ? D / 2 : D / 2 - zStart) - 0.06;
      const stripMat = new THREE.MeshStandardMaterial({ color: LEVEL_HEX[levels[si]], roughness: 0.55 });
      const fill = this.fillRatio(side, def.qtyOnly ? 14 : 5);
      const pick = this.colorPicker(side, rand);
      const slots = Math.max(1, Math.floor((L - 0.5) / 1.1));
      for (let k = 0; k < 5; k++) {
        const y = 0.35 + k * step;
        const depth = dd * (k === 0 ? 1 : 0.78);
        if (k > 0) this.boxMesh(L - 0.3, 0.08, depth, sh.board, 0, y, dir * (zStart + depth / 2), g);
        this.boxMesh(L - 0.3, 0.2, 0.05, stripMat, 0, y - 0.02, dir * (zStart + depth), g, false);
        if (!fill) continue;
        for (let j = 0; j < slots; j++) {
          if (rand() > fill) continue;
          const x = -L / 2 + 0.25 + (j + 0.5) * ((L - 0.5) / slots) + (rand() - 0.5) * 0.12;
          const sd = Math.min(0.7, depth * 0.7);
          this.addItem(out, g, [x, y + 0.27, dir * (zStart + depth * 0.55)], [0.82, 0.44, sd], pick(), [0, (rand() - 0.5) * 0.25, 0]);
        }
      }
    });
    this.boxMesh(L, 0.1, D, sh.body, 0, H - 0.02, 0, g);
    this.capPlane(def, levels, cx, cz, sx, sz, H + 0.04, root);
    return { cx, cz, sx, sz, h: H };
  }

  private buildHang(
    def: ShelfDef,
    inv: ShelfInventory | undefined,
    rand: () => number,
    out: { m: THREE.Matrix4; c: THREE.Color }[],
    root: THREE.Group
  ): ShelfBox {
    const sh = this.shared;
    const H = 6.2;
    const { g, cx, cz, sx, sz, L } = this.frameFor(def, root);
    [-1, 1].forEach(sg => this.boxMesh(0.14, H, 0.14, sh.post, sg * (L / 2 - 0.1), H / 2, 0, g));
    this.boxMesh(L, 0.1, 0.1, sh.post, 0, H - 0.4, 0, g);
    const side = inv?.sides.X;
    const fill = this.fillRatio(side, 14) || 0;
    const pick = this.colorPicker(side, rand);
    const n = Math.floor((L - 0.4) / 0.42);
    for (let j = 0; j < n; j++) {
      if (rand() > fill) continue;
      const x = -L / 2 + 0.3 + j * ((L - 0.6) / (n - 1));
      this.addItem(out, g, [x, H - 1.1, 0.06], [0.3, 1.15, 0.06], pick());
    }
    this.textPlane(def.short, cx, cz - 0.6, Math.max(sx, 2), 1.4, H + 0.05, root, { size: 1 });
    return { cx, cz, sx, sz: Math.max(sz, 1), h: H };
  }

  private buildBin(
    def: ShelfDef,
    inv: ShelfInventory | undefined,
    rand: () => number,
    out: { m: THREE.Matrix4; c: THREE.Color }[],
    root: THREE.Group
  ): ShelfBox {
    const sh = this.shared;
    const H = 1.7;
    const { g, cx, cz, sx, sz, L, D } = this.frameFor(def, root);
    this.boxMesh(L, 0.2, D, sh.body, 0, 0.1, 0, g);
    this.boxMesh(L, H, 0.12, sh.post, 0, H / 2, D / 2 - 0.06, g);
    this.boxMesh(L, H, 0.12, sh.post, 0, H / 2, -D / 2 + 0.06, g);
    this.boxMesh(0.12, H, D, sh.post, L / 2 - 0.06, H / 2, 0, g);
    this.boxMesh(0.12, H, D, sh.post, -L / 2 + 0.06, H / 2, 0, g);
    const nDiv = def.legendGroups.length;
    for (let i = 1; i < nDiv; i++) this.boxMesh(0.08, H * 0.8, D - 0.2, sh.post, -L / 2 + (i * L) / nDiv, H * 0.4, 0, g);
    const side = inv?.sides.X;
    const fill = this.fillRatio(side, 14);
    const pick = this.colorPicker(side, rand);
    const cnt = Math.floor(L * D * 1.1 * fill);
    for (let i = 0; i < cnt; i++) {
      const x = (rand() - 0.5) * (L - 0.8);
      const z = (rand() - 0.5) * (D - 0.6);
      this.addItem(out, g, [x, 0.35 + rand() * 0.9, z], [0.8, 0.36, 0.5], pick(), [rand() * 0.6, rand() * 3.14, rand() * 0.6]);
    }
    const lvl = capLevels(inv, def)[0];
    this.textPlane(def.short, cx, cz, Math.min(sx, 8), sz * 0.9, H + 0.9, root, {
      color: lvl === 'empty' ? '#6b7280' : '#1b1d22',
      alpha: 0.9,
    });
    return { cx, cz, sx, sz, h: H };
  }

  private buildCab(
    def: ShelfDef,
    inv: ShelfInventory | undefined,
    rand: () => number,
    out: { m: THREE.Matrix4; c: THREE.Color }[],
    root: THREE.Group
  ): ShelfBox {
    const sh = this.shared;
    const H = 7.4;
    const { g, cx, cz, sx, sz, L, D } = this.frameFor(def, root);
    this.boxMesh(L, H, D, sh.body, 0, H / 2, 0, g);
    const glass = new THREE.MeshStandardMaterial({ color: 0xbcd4e0, roughness: 0.1, metalness: 0.3, transparent: true, opacity: 0.5 });
    this.boxMesh(L - 0.4, H - 1.2, 0.06, glass, 0, H / 2, D / 2 + 0.02, g, false);
    const side = inv?.sides.X;
    const pick = this.colorPicker(side, rand);
    const fill = this.fillRatio(side, 14);
    for (let k = 0; k < 4; k++) {
      const y = 0.9 + k * 1.5;
      this.boxMesh(L - 0.5, 0.06, D - 0.3, sh.board, 0, y, 0, g, false);
      for (let x = -L / 2 + 0.6; x < L / 2 - 0.4; x += 0.7) if (rand() < fill) this.addItem(out, g, [x, y + 0.25, 0], [0.5, 0.4, 0.5], pick());
    }
    this.capPlane(def, capLevels(inv, def), cx, cz, sx, sz, H + 0.02, root);
    return { cx, cz, sx, sz, h: H };
  }

  private clearDynamic() {
    this.dynamic.traverse(obj => {
      const mesh = obj as THREE.Mesh;
      if (mesh.geometry && mesh.geometry !== this.shared.box) mesh.geometry.dispose();
      const mat = mesh.material as THREE.Material | undefined;
      if (mat && !Object.values(this.shared).includes(mat as never)) {
        (mat as THREE.MeshStandardMaterial).map?.dispose();
        mat.dispose();
      }
    });
    this.dynamic.clear();
    this.hits = [];
    this.boxes.clear();
    this.roots.clear();
  }

  private buildStatic() {
    const sh = this.shared;
    // Sàn gạch
    const floorCv = document.createElement('canvas');
    floorCv.width = floorCv.height = 256;
    const fc = floorCv.getContext('2d')!;
    fc.fillStyle = '#eceef0';
    fc.fillRect(0, 0, 256, 256);
    fc.strokeStyle = '#d3d7dd';
    fc.lineWidth = 3;
    for (let i = 0; i <= 2; i++) {
      fc.beginPath();
      fc.moveTo(i * 128, 0);
      fc.lineTo(i * 128, 256);
      fc.stroke();
      fc.beginPath();
      fc.moveTo(0, i * 128);
      fc.lineTo(256, i * 128);
      fc.stroke();
    }
    const floorTex = this.canvasTexture(floorCv);
    floorTex.wrapS = floorTex.wrapT = THREE.RepeatWrapping;
    const f = rinfo(STORE_FLOOR.rect);
    floorTex.repeat.set(f.sx / 4.8, f.sz / 4.8);
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(f.sx, f.sz), new THREE.MeshStandardMaterial({ map: floorTex, roughness: 0.92 }));
    floor.rotation.x = -Math.PI / 2;
    floor.position.set(f.cx, 0, f.cz);
    floor.receiveShadow = true;
    this.scene.add(floor);

    const y = rinfo(STORE_YARD.rect);
    const yard = new THREE.Mesh(new THREE.PlaneGeometry(y.sx + 6, y.sz), new THREE.MeshStandardMaterial({ color: 0xcdd1d4, roughness: 1 }));
    yard.rotation.x = -Math.PI / 2;
    yard.position.set(y.cx, -0.02, y.cz);
    yard.receiveShadow = true;
    this.scene.add(yard);
    this.textPlane(STORE_YARD.label, y.cx, y.cz + 0.5, 34, 4.2, 0.02, this.scene, { color: '#e63329', alpha: 0.75 });

    for (const [x1, y1, x2, y2, h] of STORE_WALLS) {
      const a = new THREE.Vector3(wx(x1), 0, wz(y1));
      const b = new THREE.Vector3(wx(x2), 0, wz(y2));
      const m = new THREE.Mesh(sh.box, sh.wall);
      m.scale.set(a.distanceTo(b), h, 0.28);
      m.position.set((a.x + b.x) / 2, h / 2, (a.z + b.z) / 2);
      m.rotation.y = -Math.atan2(b.z - a.z, b.x - a.x);
      m.castShadow = true;
      m.receiveShadow = true;
      this.scene.add(m);
    }

    const counterMat = new THREE.MeshStandardMaterial({ color: 0xe7e3dc, roughness: 0.7 });
    const stoolGeo = new THREE.CylinderGeometry(0.55, 0.6, 1.5, 22);
    for (const d of STORE_DECOR) this.buildDecor(d, counterMat, stoolGeo);
  }

  private buildDecor(d: DecorDef, counterMat: THREE.Material, stoolGeo: THREE.BufferGeometry) {
    const sh = this.shared;
    if (d.rect) {
      const { cx, cz, sx, sz } = rinfo(d.rect);
      if (d.kind === 'counter') {
        this.boxMesh(sx, 3.4, sz, counterMat, cx, 1.7, cz, this.scene);
        this.boxMesh(0.08, 0.5, sz - 0.4, sh.red, cx - sx / 2 - 0.04, 2.6, cz, this.scene, false);
        if (d.label) this.textPlane(d.label, cx, cz, sx, sz, 3.43, this.scene, { bg: '#eef0f2', color: '#e63329' });
      } else if (d.kind === 'cabinet') {
        const h = d.id === 'tu2' ? 6 : 5.5;
        this.boxMesh(sx, h, sz, sh.body, cx, h / 2, cz, this.scene);
        if (d.label) this.textPlane(d.label, cx, cz, sx, sz, h + 0.03, this.scene, { bg: '#eef0f2', size: 0.9 });
      } else if (d.kind === 'altar') {
        this.boxMesh(sx, 2.2, sz, sh.red, cx, 1.1, cz, this.scene);
        this.boxMesh(0.8, 0.6, 0.6, sh.gold, cx, 2.5, cz, this.scene);
        if (d.label) this.textPlane(d.label, cx, cz + 1, sx, sz * 0.5, 2.23, this.scene, { bg: '#d8343a', color: '#f6e3a2', size: 0.8 });
      } else if (d.kind === 'bikebar') {
        this.boxMesh(sx, 0.35, 0.4, sh.dark, cx, 1.6, cz, this.scene);
      }
      return;
    }
    if (!d.point) return;
    const x = wx(d.point[0]);
    const z = wz(d.point[1]);
    if (d.kind === 'stool') {
      const s = new THREE.Mesh(stoolGeo, sh.red);
      s.position.set(x, 0.75, z);
      s.castShadow = true;
      s.receiveShadow = true;
      this.scene.add(s);
    } else if (d.kind === 'mirror') {
      const glass = this.boxMesh(4.2, 5.6, 0.08, sh.mirror, x, 3.2, z, this.scene, false);
      const frame = this.boxMesh(4.4, 0.18, 0.12, sh.red, x, 6.05, z, this.scene, false);
      // Gương nằm ở đầu kệ phía dưới nó trên bản vẽ
      const owner = STORE_SHELVES.find(s => d.point![0] >= s.rect[0] && d.point![0] <= s.rect[2] && d.point![1] + 15 >= s.rect[1] && d.point![1] + 15 <= s.rect[3]);
      if (owner) this.attachments.set(owner.id, [...(this.attachments.get(owner.id) || []), glass, frame]);
    } else if (d.kind === 'speaker') {
      this.boxMesh(0.1, 5.5, 0.1, sh.post, x, 2.75, z, this.scene);
      const spk = new THREE.Mesh(new THREE.CylinderGeometry(0.9, 0.9, 0.5, 5), sh.dark);
      spk.position.set(x, 5.6, z);
      spk.castShadow = true;
      this.scene.add(spk);
    }
  }
}
