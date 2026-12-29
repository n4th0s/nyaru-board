import * as THREE from "three";
import { diceFor, faceText, SOLIDS, type Die, type Face, type Kind, type Vec3 } from "./shapes.ts";
import { clampToTray, clusterOffset, dieScale, TRAY, type Pose } from "./simulate.ts";

type Look = { body: string; ink: string };

/** D100 は十の位を濃い色、一の位を明るい色にして、同じ組は同じ色味にする */
function lookOf(die: Die, count: number, color: string): Look {
  if (die.role === "tens" || die.role === "ones") {
    const base = new THREE.Color(color);
    if (count > 1) base.setHSL(die.unit / count, 0.5, 0.65);
    if (die.role === "tens") base.multiplyScalar(0.28);
    return { body: `#${base.getHexString()}`, ink: die.role === "tens" ? "#ffffff" : "#16181c" };
  }
  if (die.shape === "d6" && die.role === "plain") return { body: "#f4efe2", ink: "#1b1b1b" };
  return { body: color, ink: "#16181c" };
}

const PIPS: Record<number, [number, number][]> = {
  1: [[0, 0]],
  2: [[-1, -1], [1, 1]],
  3: [[-1, -1], [0, 0], [1, 1]],
  4: [[-1, -1], [1, -1], [-1, 1], [1, 1]],
  5: [[-1, -1], [1, -1], [0, 0], [-1, 1], [1, 1]],
  6: [[-1, -1], [1, -1], [-1, 0], [1, 0], [-1, 1], [1, 1]],
};

function drawFace(text: string, ink: string, pips: boolean): THREE.CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 128;
  const g = canvas.getContext("2d")!;
  g.fillStyle = ink;
  if (pips) {
    const n = Number(text);
    // 日本のダイスらしく1の目は大きな赤
    if (n === 1) g.fillStyle = "#c62828";
    for (const [x, y] of PIPS[n]) {
      g.beginPath();
      g.arc(64 + x * 34, 64 + y * 34, n === 1 ? 24 : 13, 0, Math.PI * 2);
      g.fill();
    }
  } else {
    g.font = `bold ${text.length > 1 ? 80 : 100}px system-ui, sans-serif`;
    g.textAlign = "center";
    g.textBaseline = "alphabetic";
    const m = g.measureText(text);
    const y = 64 + (m.actualBoundingBoxAscent - m.actualBoundingBoxDescent) / 2;
    g.fillText(text, 64, y);
    // 逆さでも 6 と 9 を見分けられるように下線を引く
    if (text === "6" || text === "9") g.fillRect(38, y + 8, 52, 8);
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  return texture;
}

const vec = (v: Vec3) => new THREE.Vector3(...v);

function bodyGeometry(faces: Face[]): THREE.BufferGeometry {
  const points = faces.flatMap((f) => f.loop.slice(2).flatMap((v, i) => [f.loop[0], f.loop[i + 1], v]));
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(points.flat(), 3));
  geometry.computeVertexNormals(); // 頂点を共有しないので、面ごとに平らな陰影になる
  return geometry;
}

/** 面の上に貼る数字。up の方向が文字の上になる */
function decal(texture: THREE.Texture, at: THREE.Vector3, normal: THREE.Vector3, up: THREE.Vector3, size: number): THREE.Mesh {
  const mesh = new THREE.Mesh(
    new THREE.PlaneGeometry(size, size),
    new THREE.MeshStandardMaterial({ map: texture, transparent: true, roughness: 0.5, polygonOffset: true, polygonOffsetFactor: -2 }),
  );
  const y = up.clone().addScaledVector(normal, -up.dot(normal)).normalize();
  mesh.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(y.clone().cross(normal), y, normal));
  mesh.position.copy(at).addScaledVector(normal, 0.006);
  return mesh;
}

/** ダイスのトレイを描く。どう動くかは simulate.ts が決める */
export class DiceScene {
  private renderer: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private camera = new THREE.PerspectiveCamera(32, TRAY.halfX / TRAY.halfZ, 1, 100);
  private dice: THREE.Group[] = [];

  constructor(canvas: HTMLCanvasElement) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
    this.renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
    this.renderer.shadowMap.enabled = true;
    this.camera.position.set(0, 23, 3.2);
    this.camera.lookAt(0, 0, 0.1);

    this.scene.background = new THREE.Color("#17352b");
    this.scene.add(new THREE.HemisphereLight("#ffffff", "#7a8a80", 1.9));
    const sun = new THREE.DirectionalLight("#fff4e0", 2.2);
    sun.position.set(-7, 18, 5);
    sun.castShadow = true;
    sun.shadow.mapSize.set(1024, 1024);
    sun.shadow.radius = 4;
    Object.assign(sun.shadow.camera, { left: -11, right: 11, top: 11, bottom: -11 });
    this.scene.add(sun);
    const felt = new THREE.Mesh(
      new THREE.PlaneGeometry(60, 60),
      new THREE.MeshStandardMaterial({ color: "#2b5d4b", roughness: 1 }),
    );
    felt.rotation.x = -Math.PI / 2;
    felt.receiveShadow = true;
    this.scene.add(felt);
  }

  resize(width: number, height: number): void {
    if (!width || !height) return;
    this.renderer.setSize(width, height, false);
    this.render();
  }

  setDice(kind: Kind, count: number, color: string): void {
    this.clearDice();
    const dice = diceFor(kind, count);
    const scale = dieScale(dice.length);
    const textures = new Map<string, THREE.Texture>();
    this.dice = dice.map((die) => {
      const { body, ink } = lookOf(die, count, color);
      const { faces, vertices } = SOLIDS[die.shape];
      const group = new THREE.Group();
      const mesh = new THREE.Mesh(
        bodyGeometry(faces),
        new THREE.MeshStandardMaterial({ color: body, roughness: 0.35 }),
      );
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      group.add(mesh);
      const pips = die.shape === "d6" && die.role === "plain";
      const texture = (text: string) => {
        const key = `${text}/${ink}`;
        if (!textures.has(key)) textures.set(key, drawFace(text, ink, pips));
        return textures.get(key)!;
      };
      for (const face of faces) {
        const center = vec(face.center);
        const normal = vec(face.normal);
        if (die.shape === "d4") {
          // 4面ダイスは頂点の近くに、その頂点の数字を書く
          for (const corner of face.loop) {
            const toCorner = vec(corner).sub(center);
            const at = center.clone().addScaledVector(toCorner, 0.45);
            group.add(decal(texture(String(vertices.indexOf(corner) + 1)), at, normal, toCorner, 0.85));
          }
          continue;
        }
        const up = die.shape === "d6" ? vec(face.loop[0]).add(vec(face.loop[1])).multiplyScalar(0.5) : vec(face.loop[0]);
        const size = { d6: pips ? 1.6 : 1.3, d8: 0.85, d10: 0.85 }[die.shape];
        group.add(decal(texture(faceText(die, face.label)), center, normal, up.sub(center), size));
      }
      group.scale.setScalar(scale);
      this.scene.add(group);
      return group;
    });
  }

  setPoses(poses: Pose[]): void {
    poses.forEach(({ p, q }, i) => {
      this.dice[i]?.position.set(...p);
      this.dice[i]?.quaternion.set(...q);
    });
    this.render();
  }

  /** 手に持っているときの見た目。shake は振っている時間（秒）で、0 なら静止 */
  hold(x: number, z: number, shake: number): void {
    const total = this.dice.length;
    const scale = dieScale(total);
    const at = clampToTray(x, z, total);
    this.dice.forEach((die, i) => {
      const [ox, oy, oz] = clusterOffset(i, total);
      const wobble = shake ? 0.35 * scale : 0;
      die.position.set(
        at.x + ox * 0.85 + Math.sin(shake * 31 + i * 2.1) * wobble,
        2 * scale + oy * 0.85 + Math.sin(shake * 37 + i * 1.3) * wobble,
        at.z + oz * 0.85 + Math.cos(shake * 29 + i * 1.7) * wobble,
      );
      die.rotation.set(0.7 + i * 1.1 + shake * 9, 0.5 + i * 0.7 + shake * 7, 0.3 + i * 0.9 + shake * 5);
    });
    this.render();
  }

  /** 画面上の位置（canvas 左上からの割合）を、トレイ上の座標に直す */
  toTray(u: number, v: number): { x: number; z: number } {
    const ray = new THREE.Raycaster();
    ray.setFromCamera(new THREE.Vector2(u * 2 - 1, 1 - v * 2), this.camera);
    const hit = ray.ray.intersectPlane(new THREE.Plane(new THREE.Vector3(0, 1, 0), -2), new THREE.Vector3());
    return { x: hit?.x ?? 0, z: hit?.z ?? 0 };
  }

  private render(): void {
    this.renderer.render(this.scene, this.camera);
  }

  private clearDice(): void {
    for (const group of this.dice) {
      this.scene.remove(group);
      group.traverse((o) => {
        if (!(o instanceof THREE.Mesh)) return;
        o.geometry.dispose();
        o.material.map?.dispose();
        o.material.dispose();
      });
    }
    this.dice = [];
  }

  dispose(): void {
    this.clearDice();
    this.renderer.dispose();
  }
}
