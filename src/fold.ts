// Развёртка → согнутая деталь в 3D (раздел «Гибы» карточки позиции, вид «3D»).
// Контур детали триангулируем и режем по линиям гиба: части между линиями — полки, полоса вокруг линии — зона
// гиба. Полки — дерево от самой большой (основание стоит на месте); каждая следующая поворачивается вокруг своей
// линии гиба на угол гиба вверх или вниз. Зона гиба — дуга: внутренний радиус R, нейтральный слой на K·T от
// внутренней стороны (K по DIN 6935), ширина зоны на развёртке BA = угол × (R + K·T), линия гиба — посередине.
// Размеры — из развёртки и толщины позиции, в мм. Углов и направлений гиба в DXF нет — их задаёт человек
// (по умолчанию 90° вверх). Только расчёт: массивы для three.js собирает FoldView; three здесь — лишь триангуляция.
import { ShapeUtils, Vector2 } from 'three';

export interface FoldParam {
  angle: number; // градусы, 0…180
  up: boolean; // вверх (к смотрящему на развёртку) или вниз
}

export interface FoldInput {
  outer: number[][]; // плоские массивы x0,y0,x1,y1… (как в Preview)
  holes: number[][];
  bends: number[][];
  scale: number; // мм детали на единицу эскиза (PDF — масштаб вида, DXF — 1)
  thickness: number; // мм
  radius: number; // внутренний радиус гиба, мм
  params: FoldParam[]; // по линиям гиба, по порядку bends
}

/** Что вышло с линией гиба в 3D */
export interface FoldBendState {
  folded: boolean;
  why?: string; // почему не согнута
}

interface BendGeo {
  ox: number; // начало отрезка, мм
  oy: number;
  dx: number; // вдоль линии, единичный
  dy: number;
  nx: number; // поперёк — к дочерней полке (после построения дерева)
  ny: number;
  len: number;
  w: number; // полуширина зоны гиба на развёртке, мм
  theta: number; // итоговый угол, рад
  up: boolean;
  part: number; // деталь (−1 — линия вне контуров)
  parent: number; // полка, к которой гиб крепится (−1 — не согнут)
  child: number;
  why?: string;
}

interface PartMesh {
  xs: number[]; // вершины развёртки после разрезки, мм
  ys: number[];
  tris: Int32Array; // по три вершины, против часовой
  map: Int32Array; // на треугольник: ≥ 0 — полка (жёстко), < 0 — зона гиба −1−b
  bnd: Int32Array; // граничные рёбра: i, j, треугольник
  bndN: Float64Array; // нормали стенок в концах ребра: nix, niy, njx, njy (сглажены на плавных дугах)
  corners: Int32Array; // острые углы контура: вершина, треугольник (вертикальные рёбра)
}

export interface FoldModel {
  T: number;
  K: number;
  bends: BendGeo[];
  state: FoldBendState[];
  parts: PartMesh[];
  faceBend: Int32Array; // гиб, которым полка крепится к родителю (−1 — основание детали)
  faceOrder: number[]; // родитель раньше детей
  pos: Float32Array; // треугольники: верх, низ, стенки — по 3 вершины
  nrm: Float32Array;
  zone: Int16Array; // на вершину: −1 — полка, иначе номер гиба (цвет)
  line: Float32Array; // отрезки контура: верх, низ, вертикальные рёбра
  label: Float32Array; // на гиб: точка для номера (NaN — гиб не согнут)
  bbox: Float64Array; // minX, minY, minZ, maxX, maxY, maxZ после fold()
  triCount: number;
}

// ---------- аффинные преобразования 3×4 (по строкам) ----------

type Aff = Float64Array;
const ID: Aff = new Float64Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0]);

function mul(A: Aff, B: Aff): Aff {
  const o = new Float64Array(12);
  for (let r = 0; r < 3; r++) {
    const a0 = A[r * 4];
    const a1 = A[r * 4 + 1];
    const a2 = A[r * 4 + 2];
    for (let c = 0; c < 4; c++) o[r * 4 + c] = a0 * B[c] + a1 * B[4 + c] + a2 * B[8 + c] + (c === 3 ? A[r * 4 + 3] : 0);
  }
  return o;
}

/** Локальные координаты гиба (s поперёк к дочерней полке, t вдоль, z) → развёртка */
const frameOf = (b: BendGeo): Aff => new Float64Array([b.nx, b.dx, 0, b.ox, b.ny, b.dy, 0, b.oy, 0, 0, 1, 0]);
const frameInv = (b: BendGeo): Aff =>
  new Float64Array([b.nx, b.ny, 0, -(b.nx * b.ox + b.ny * b.oy), b.dx, b.dy, 0, -(b.dx * b.ox + b.dy * b.oy), 0, 0, 1, 0]);

const sinc = (x: number) => (Math.abs(x) < 1e-6 ? 1 - (x * x) / 6 : Math.sin(x) / x);
const versc = (x: number) => (Math.abs(x) < 1e-6 ? x / 2 : (2 * Math.sin(x / 2) ** 2) / x); // (1 − cos x) / x

/** K-фактор (доля толщины от внутренней стороны до нейтрального слоя) по DIN 6935 */
export const kFactor = (R: number, T: number): number => Math.min(0.5, Math.max(0.25, (0.65 + 0.5 * Math.log10(Math.max(R, 1e-3) / T)) / 2));

/**
 * Дочерняя полка в локальных координатах гиба: поворот на θ в плоскости (s, z) вокруг оси гиба.
 * Сгиб вверх: центр дуги над началом зоны (s = −w), на высоте T + R; R = 2w/θ − K·T (при частичном сгибе радиус больше:
 * зона на развёртке та же, угол меньше). Вниз — то же, отражённое по толщине.
 */
function childLocal(theta: number, w: number, T: number, K: number, up: boolean): Aff {
  const c = Math.cos(theta);
  const s = Math.sin(theta);
  const a = (1 - K) * T; // (R + T) − ρ
  const ts = -w + 2 * w * sinc(theta) + a * s - w * c; // −w + (R+T)·sinθ − w·cosθ
  const tz = 2 * w * versc(theta) + a * (1 - c) - w * s; // (R+T)(1 − cosθ) − w·sinθ
  const R: Aff = new Float64Array([c, 0, -s, ts, 0, 1, 0, 0, s, 0, c, tz]);
  if (up) return R;
  const M: Aff = new Float64Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, -1, T]);
  return mul(M, mul(R, M));
}

// ---------- триангуляция и разрезка ----------

const EDGE = (a: number, b: number, nv: number) => (a < b ? a * nv + b : b * nv + a);

function ringOf(a: number[], k: number): Vector2[] {
  const out: Vector2[] = [];
  for (let i = 0; i + 1 < a.length; i += 2) {
    const v = new Vector2(a[i] * k, a[i + 1] * k);
    const last = out[out.length - 1];
    if (!last || Math.hypot(v.x - last.x, v.y - last.y) > 1e-6) out.push(v);
  }
  while (out.length > 2 && Math.hypot(out[0].x - out[out.length - 1].x, out[0].y - out[out.length - 1].y) <= 1e-6) out.pop();
  return out.length >= 3 ? out : [];
}

function inRing(x: number, y: number, r: Vector2[]): boolean {
  let ins = false;
  for (let i = 0, j = r.length - 1; i < r.length; j = i++) {
    const a = r[i];
    const b = r[j];
    if (a.y > y !== b.y > y && x < ((b.x - a.x) * (y - a.y)) / (b.y - a.y) + a.x) ins = !ins;
  }
  return ins;
}

/** Режет все треугольники прямой n·v = c (вершины ближе eps — на прямой); общие рёбра режутся в одной точке */
function splitLine(xs: number[], ys: number[], tris: number[], nx: number, ny: number, c: number, eps: number): number[] {
  const out: number[] = [];
  const cache = new Map<string, number>();
  const fv = (i: number) => {
    const v = nx * xs[i] + ny * ys[i] - c;
    return Math.abs(v) < eps ? 0 : v;
  };
  const cut = (i: number, j: number, fi: number, fj: number) => {
    const [a, b, fa, fb] = i < j ? [i, j, fi, fj] : [j, i, fj, fi];
    const key = `${a}_${b}`;
    let k = cache.get(key);
    if (k === undefined) {
      const t = fa / (fa - fb);
      k = xs.length;
      xs.push(xs[a] + (xs[b] - xs[a]) * t);
      ys.push(ys[a] + (ys[b] - ys[a]) * t);
      cache.set(key, k);
    }
    return k;
  };
  for (let q = 0; q < tris.length; q += 3) {
    const v = [tris[q], tris[q + 1], tris[q + 2]];
    const f = v.map(fv);
    const pos = f.filter((x) => x > 0).length;
    const neg = f.filter((x) => x < 0).length;
    if (!pos || !neg) {
      out.push(v[0], v[1], v[2]);
      continue;
    }
    // особая вершина — первой (порядок обхода сохраняется)
    const lead = pos + neg === 2 ? f.indexOf(0) : pos === 1 ? f.findIndex((x) => x > 0) : f.findIndex((x) => x < 0);
    const [a, b, cc] = [v[lead], v[(lead + 1) % 3], v[(lead + 2) % 3]];
    const [fa, fb, fc] = [f[lead], f[(lead + 1) % 3], f[(lead + 2) % 3]];
    if (pos + neg === 2) {
      const X = cut(b, cc, fb, fc);
      out.push(a, b, X, a, X, cc);
    } else {
      const X = cut(a, b, fa, fb);
      const Y = cut(a, cc, fa, fc);
      out.push(a, X, Y, X, b, cc, X, cc, Y);
    }
  }
  return out;
}

// ---------- построение ----------

/** Сколько полосок на зону гиба (дуга из плоских полосок): 7,5° на полоску, при многих гибах — реже */
const stripsOf = (deg: number, many: boolean) => Math.max(2, Math.min(many ? 6 : 12, 2 * Math.ceil(deg / 15)));

export function buildFold(inp: FoldInput): FoldModel {
  const T = Math.max(inp.thickness, 0.1);
  const R = Math.max(inp.radius, 0);
  const K = kFactor(R, T);
  const rho = R + K * T;
  const k = inp.scale || 1;

  const outers = inp.outer.map((a) => ringOf(a, k)).filter((r) => r.length);
  const holes = inp.holes.map((a) => ringOf(a, k)).filter((r) => r.length);
  const many = inp.bends.length > 8;

  let diag = 1;
  for (const r of outers) {
    let x0 = Infinity;
    let y0 = Infinity;
    let x1 = -Infinity;
    let y1 = -Infinity;
    for (const v of r) {
      x0 = Math.min(x0, v.x);
      y0 = Math.min(y0, v.y);
      x1 = Math.max(x1, v.x);
      y1 = Math.max(y1, v.y);
    }
    diag = Math.max(diag, Math.hypot(x1 - x0, y1 - y0));
  }
  const eps = 1e-6 * Math.max(diag, 100); // вершина «на прямой»
  const tolT = Math.max(1, diag * 1e-3); // конец линии гиба может не дойти до края (упрощение эскиза, округление)

  const bends: BendGeo[] = inp.bends.map((a, i) => {
    const n = a.length;
    const x0 = (a[0] ?? 0) * k;
    const y0 = (a[1] ?? 0) * k;
    const x1 = (a[n - 2] ?? 0) * k;
    const y1 = (a[n - 1] ?? 0) * k;
    const len = Math.hypot(x1 - x0, y1 - y0);
    const p = inp.params[i] ?? { angle: 90, up: true };
    const theta = (Math.min(180, Math.max(0, p.angle)) * Math.PI) / 180;
    const dx = len ? (x1 - x0) / len : 1;
    const dy = len ? (y1 - y0) / len : 0;
    const mx = (x0 + x1) / 2;
    const my = (y0 + y1) / 2;
    const part = len ? outers.findIndex((r) => inRing(mx, my, r)) : -1;
    return { ox: x0, oy: y0, dx, dy, nx: -dy, ny: dx, len, w: (theta * rho) / 2, theta, up: p.up, part, parent: -1, child: -1, ...(part < 0 ? { why: 'линия вне контура детали' } : {}) };
  });

  const parts: PartMesh[] = [];
  const faceBendList: number[] = [];
  const faceOrder: number[] = [];
  let faceBase = 0;

  outers.forEach((outer, pi) => {
    // отверстия этого контура (если внутри есть другой контур-«остров» с этим отверстием — отверстие его)
    const own = holes.filter((h) => inRing(h[0].x, h[0].y, outer) && !outers.some((o) => o !== outer && inRing(h[0].x, h[0].y, o) && inRing(o[0].x, o[0].y, outer)));
    const faces = ShapeUtils.triangulateShape(
      outer.map((v) => v.clone()),
      own.map((h) => h.map((v) => v.clone())),
    );
    const xs: number[] = [];
    const ys: number[] = [];
    for (const r of [outer, ...own])
      for (const v of r) {
        xs.push(v.x);
        ys.push(v.y);
      }
    let tris: number[] = [];
    for (const [a, b, c] of faces) {
      const ar = (xs[b] - xs[a]) * (ys[c] - ys[a]) - (xs[c] - xs[a]) * (ys[b] - ys[a]);
      if (Math.abs(ar) < 1e-12) continue;
      if (ar > 0) tris.push(a, b, c);
      else tris.push(a, c, b);
    }
    const nOrig = xs.length;

    // разрезка: средняя линия каждого гиба и полоски зоны гиба
    const mine = bends.map((b, i) => ({ b, i })).filter((x) => x.b.part === pi);
    for (const { b } of mine) {
      const c0 = b.nx * b.ox + b.ny * b.oy;
      tris = splitLine(xs, ys, tris, b.nx, b.ny, c0, eps);
      if (b.w > eps * 10) {
        const N = stripsOf((b.theta * 180) / Math.PI, many);
        for (let j = 0; j <= N; j++) if (j * 2 !== N) tris = splitLine(xs, ys, tris, b.nx, b.ny, c0 - b.w + (2 * b.w * j) / N, eps);
      }
    }
    const nt = tris.length / 3;
    const nv = xs.length;

    // рёбра → треугольники
    const edgeTri = new Map<number, number[]>();
    for (let t = 0; t < nt; t++)
      for (let e = 0; e < 3; e++) {
        const key = EDGE(tris[t * 3 + e], tris[t * 3 + ((e + 1) % 3)], nv);
        const l = edgeTri.get(key);
        if (l) l.push(t);
        else edgeTri.set(key, [t]);
      }
    const sOf = (b: BendGeo, x: number, y: number) => (x - b.ox) * b.nx + (y - b.oy) * b.ny;
    const tOf = (b: BendGeo, x: number, y: number) => (x - b.ox) * b.dx + (y - b.oy) * b.dy;
    const onBend = (b: BendGeo, i: number) => {
      const t = tOf(b, xs[i], ys[i]);
      return Math.abs(sOf(b, xs[i], ys[i])) <= eps * 2 && t >= -tolT && t <= b.len + tolT;
    };

    // полки: связные части, не переходя через линии гиба
    const parentOf = new Int32Array(nt).map((_, i) => i);
    const find = (i: number): number => {
      while (parentOf[i] !== i) i = parentOf[i] = parentOf[parentOf[i]];
      return i;
    };
    const blocked: { b: number; t1: number; t2: number }[] = [];
    for (const [key, l] of edgeTri) {
      if (l.length !== 2) continue;
      const i = Math.floor(key / nv);
      const j = key % nv;
      const hit = mine.find(({ b }) => onBend(b, i) && onBend(b, j));
      if (hit) blocked.push({ b: hit.i, t1: l[0], t2: l[1] });
      else parentOf[find(l[0])] = find(l[1]);
    }
    const label = new Int32Array(nt);
    const ids = new Map<number, number>();
    for (let t = 0; t < nt; t++) {
      const r = find(t);
      if (!ids.has(r)) ids.set(r, ids.size);
      label[t] = ids.get(r)!;
    }
    const nf = ids.size;
    const area = new Float64Array(nf);
    const cx = new Float64Array(nt);
    const cy = new Float64Array(nt);
    for (let t = 0; t < nt; t++) {
      const [a, b, c] = [tris[t * 3], tris[t * 3 + 1], tris[t * 3 + 2]];
      area[label[t]] += ((xs[b] - xs[a]) * (ys[c] - ys[a]) - (xs[c] - xs[a]) * (ys[b] - ys[a])) / 2;
      cx[t] = (xs[a] + xs[b] + xs[c]) / 3;
      cy[t] = (ys[a] + ys[b] + ys[c]) / 3;
    }

    // какие полки разделяет каждый гиб: по большинству рёбер (сторона «−» и «+» исходной нормали)
    const pair = new Map<number, [number, number]>();
    for (const { i } of mine) {
      const b = bends[i];
      const votes = new Map<string, number>();
      for (const e of blocked) {
        if (e.b !== i) continue;
        const [l1, l2] = [label[e.t1], label[e.t2]];
        if (l1 === l2) continue;
        const neg = sOf(b, cx[e.t1], cy[e.t1]) < 0 ? l1 : l2;
        const key = `${neg}_${neg === l1 ? l2 : l1}`;
        votes.set(key, (votes.get(key) ?? 0) + 1);
      }
      const best = [...votes].sort((x, y) => y[1] - x[1])[0];
      if (best) pair.set(i, best[0].split('_').map(Number) as [number, number]);
      else b.why = 'линия не отделяет полку (не доходит до края детали) — в 3D не согнута';
    }

    // дерево полок от самой большой
    const faceBend = new Int32Array(nf).fill(-1);
    const seen = new Uint8Array(nf);
    let root = 0;
    for (let f = 1; f < nf; f++) if (area[f] > area[root]) root = f;
    const visit = (r: number) => {
      const queue = [r];
      seen[r] = 1;
      while (queue.length) {
        const P = queue.shift()!;
        faceOrder.push(faceBase + P);
        for (const { i } of mine) {
          const pr = pair.get(i);
          const b = bends[i];
          if (!pr || b.parent >= 0 || b.why || (pr[0] !== P && pr[1] !== P)) continue;
          const C = pr[0] === P ? pr[1] : pr[0];
          if (seen[C]) {
            b.why = 'замыкает контур из гибов — в 3D не согнута';
            continue;
          }
          if (pr[0] !== P) {
            b.nx = -b.nx;
            b.ny = -b.ny;
          }
          b.parent = faceBase + P;
          b.child = faceBase + C;
          faceBend[C] = i;
          seen[C] = 1;
          queue.push(C);
        }
      }
    };
    visit(root);
    // несвязные с основанием части (не должно быть) — свои основания
    for (let f = 0; f < nf; f++) if (!seen[f]) visit(f);
    for (let f = 0; f < nf; f++) faceBendList.push(faceBend[f]);

    // треугольник: полка (жёстко) или зона гиба своей полки
    const map = new Int32Array(nt);
    for (let t = 0; t < nt; t++) {
      const F = faceBase + label[t];
      map[t] = F;
      for (const { i } of mine) {
        const b = bends[i];
        if (b.parent < 0 || b.w <= eps * 10 || (b.parent !== F && b.child !== F)) continue;
        const s = sOf(b, cx[t], cy[t]);
        const tt = tOf(b, cx[t], cy[t]);
        const m = 2 * b.w + tolT;
        if (Math.abs(s) < b.w && tt > -m && tt < b.len + m && (b.child === F ? s > 0 : s < 0)) {
          map[t] = -1 - i;
          break;
        }
      }
    }

    // граница: рёбра одного треугольника; нормали стенок, на плавных дугах — сглаженные
    const bnd: number[] = [];
    for (const [key, l] of edgeTri) {
      if (l.length !== 1) continue;
      const t = l[0];
      const i = Math.floor(key / nv);
      const j = key % nv;
      // направление обхода — как в треугольнике (металл слева)
      let a = i;
      let b = j;
      for (let e = 0; e < 3; e++) if (tris[t * 3 + e] === j && tris[t * 3 + ((e + 1) % 3)] === i) [a, b] = [j, i];
      bnd.push(a, b, t);
    }
    const nb = bnd.length / 3;
    const en = new Float64Array(nb * 2);
    const at = new Map<number, number[]>(); // вершина → граничные рёбра
    for (let e = 0; e < nb; e++) {
      const [a, b] = [bnd[e * 3], bnd[e * 3 + 1]];
      const L = Math.hypot(xs[b] - xs[a], ys[b] - ys[a]) || 1;
      en[e * 2] = (ys[b] - ys[a]) / L; // наружу — справа от обхода
      en[e * 2 + 1] = -(xs[b] - xs[a]) / L;
      for (const v of [a, b]) {
        const l = at.get(v);
        if (l) l.push(e);
        else at.set(v, [e]);
      }
    }
    const SMOOTH = Math.cos((30 * Math.PI) / 180);
    const bndN = new Float64Array(nb * 4);
    const corners: number[] = [];
    for (let e = 0; e < nb; e++)
      for (let end = 0; end < 2; end++) {
        const v = bnd[e * 3 + end];
        const other = (at.get(v) ?? []).find((o) => o !== e);
        let nx = en[e * 2];
        let ny = en[e * 2 + 1];
        if (other !== undefined) {
          const ox = en[other * 2];
          const oy = en[other * 2 + 1];
          if (nx * ox + ny * oy > SMOOTH) {
            const L = Math.hypot(nx + ox, ny + oy) || 1;
            nx = (nx + ox) / L;
            ny = (ny + oy) / L;
          } else if (end === 0 && v < nOrig) corners.push(v, bnd[e * 3 + 2]);
        }
        bndN[e * 4 + end * 2] = nx;
        bndN[e * 4 + end * 2 + 1] = ny;
      }

    parts.push({ xs, ys, tris: Int32Array.from(tris), map, bnd: Int32Array.from(bnd), bndN, corners: Int32Array.from(corners) });
    faceBase += nf;
  });

  for (const b of bends) if (!b.why && b.parent < 0 && b.part >= 0) b.why = 'в 3D не согнута';
  const triCount = parts.reduce((s, p) => s + p.tris.length / 3, 0);
  const wallCount = parts.reduce((s, p) => s + p.bnd.length / 3, 0);
  const nVert = triCount * 6 + wallCount * 6;
  const zone = new Int16Array(nVert);
  let o = 0;
  for (const p of parts) {
    const zt = (t: number) => (p.map[t] < 0 ? -1 - p.map[t] : -1);
    for (let side = 0; side < 2; side++) for (let t = 0; t < p.tris.length / 3; t++) zone.fill(zt(t), o, (o += 3));
    for (let e = 0; e < p.bnd.length / 3; e++) zone.fill(zt(p.bnd[e * 3 + 2]), o, (o += 6));
  }
  const lineVerts = parts.reduce((s, p) => s + (p.bnd.length / 3) * 4 + p.corners.length, 0);

  const model: FoldModel = {
    T,
    K,
    bends,
    state: bends.map((b) => (b.parent >= 0 ? { folded: true } : { folded: false, why: b.why ?? 'в 3D не согнута' })),
    parts,
    faceBend: Int32Array.from(faceBendList),
    faceOrder,
    pos: new Float32Array(nVert * 3),
    nrm: new Float32Array(nVert * 3),
    zone,
    line: new Float32Array(lineVerts * 3),
    label: new Float32Array(bends.length * 3),
    bbox: new Float64Array(6),
    triCount,
  };
  fold(model, 1);
  return model;
}

// ---------- сгиб ----------

/**
 * Согнуть модель на долю f (0 — развёртка, 1 — готовая деталь): пересчитывает pos, nrm, line, label, bbox.
 * Координаты детали: развёртка в плоскости XY, металл — z от 0 до T, сгиб «вверх» — к +Z.
 */
export function fold(m: FoldModel, f: number): void {
  const { T, K, bends } = m;
  const nf = m.faceBend.length;
  const W: Aff[] = new Array(nf);
  const A: (Aff | null)[] = bends.map(() => null); // зона гиба: локальные координаты гиба → мир
  const th = bends.map((b) => b.theta * Math.max(0, Math.min(1, f)));
  for (const F of m.faceOrder) {
    const bi = m.faceBend[F];
    if (bi < 0) {
      W[F] = ID;
      continue;
    }
    const b = bends[bi];
    const Wp = W[b.parent] ?? ID;
    const Lb = frameOf(b);
    A[bi] = mul(Wp, Lb);
    W[F] = mul(A[bi]!, mul(childLocal(th[bi], b.w, T, K, b.up), frameInv(b)));
  }
  for (let F = 0; F < nf; F++) W[F] ??= ID;

  // точка и направление в мир: полка — W, зона гиба — дуга в локальных координатах гиба
  const P = new Float64Array(3);
  const N = new Float64Array(3);
  const put = (Mx: Aff, x: number, y: number, z: number, vx: number, vy: number, vz: number) => {
    P[0] = Mx[0] * x + Mx[1] * y + Mx[2] * z + Mx[3];
    P[1] = Mx[4] * x + Mx[5] * y + Mx[6] * z + Mx[7];
    P[2] = Mx[8] * x + Mx[9] * y + Mx[10] * z + Mx[11];
    N[0] = Mx[0] * vx + Mx[1] * vy + Mx[2] * vz;
    N[1] = Mx[4] * vx + Mx[5] * vy + Mx[6] * vz;
    N[2] = Mx[8] * vx + Mx[9] * vy + Mx[10] * vz;
  };
  const mapPt = (map: number, x: number, y: number, z: number, vx: number, vy: number, vz: number) => {
    if (map >= 0) return put(W[map], x, y, z, vx, vy, vz);
    const bi = -1 - map;
    const b = bends[bi];
    const theta = th[bi];
    let s = (x - b.ox) * b.nx + (y - b.oy) * b.ny;
    const t = (x - b.ox) * b.dx + (y - b.oy) * b.dy;
    // локально: n поперёк, d вдоль; направление тоже в локальные
    let ds = vx * b.nx + vy * b.ny;
    const dt = vx * b.dx + vy * b.dy;
    let zz = b.up ? z : T - z;
    let dz = b.up ? vz : -vz;
    const u = Math.max(0, Math.min(2 * b.w, s + b.w));
    const phi = b.w > 0 ? (theta * u) / (2 * b.w) : 0;
    const c = Math.cos(phi);
    const sn = Math.sin(phi);
    const a = (1 - K) * T - zz;
    s = -b.w + u * sinc(phi) + a * sn;
    zz = u * versc(phi) + (1 - K) * T * (1 - c) + zz * c;
    const ds2 = ds * c - dz * sn;
    dz = ds * sn + dz * c;
    ds = ds2;
    if (!b.up) {
      zz = T - zz;
      dz = -dz;
    }
    put(A[bi] ?? ID, s, t, zz, ds, dt, dz);
  };

  let o = 0;
  const pos = m.pos;
  const nrm = m.nrm;
  const emit = () => {
    pos[o] = P[0];
    pos[o + 1] = P[1];
    pos[o + 2] = P[2];
    nrm[o] = N[0];
    nrm[o + 1] = N[1];
    nrm[o + 2] = N[2];
    o += 3;
  };
  for (const p of m.parts) {
    const { xs, ys, tris, map } = p;
    const nt = tris.length / 3;
    for (let t = 0; t < nt; t++)
      for (let e = 0; e < 3; e++) {
        const v = tris[t * 3 + e];
        mapPt(map[t], xs[v], ys[v], T, 0, 0, 1);
        emit();
      }
    for (let t = 0; t < nt; t++)
      for (const e of [0, 2, 1]) {
        const v = tris[t * 3 + e];
        mapPt(map[t], xs[v], ys[v], 0, 0, 0, -1);
        emit();
      }
    const nb = p.bnd.length / 3;
    for (let e = 0; e < nb; e++) {
      const [i, j, t] = [p.bnd[e * 3], p.bnd[e * 3 + 1], p.bnd[e * 3 + 2]];
      const mp = map[t];
      const n = p.bndN;
      // i0, j0, j1, i0, j1, i1 — наружу
      const seq: [number, number, number][] = [
        [i, 0, 0],
        [j, 0, 1],
        [j, T, 1],
        [i, 0, 0],
        [j, T, 1],
        [i, T, 0],
      ];
      for (const [v, z, end] of seq) {
        mapPt(mp, xs[v], ys[v], z, n[e * 4 + end * 2], n[e * 4 + end * 2 + 1], 0);
        emit();
      }
    }
  }

  // контур: верх и низ границы, вертикальные рёбра в острых углах
  let l = 0;
  const line = m.line;
  const lput = () => {
    line[l] = P[0];
    line[l + 1] = P[1];
    line[l + 2] = P[2];
    l += 3;
  };
  for (const p of m.parts) {
    const { xs, ys, map, bnd, corners } = p;
    for (let e = 0; e < bnd.length / 3; e++) {
      const [i, j, t] = [bnd[e * 3], bnd[e * 3 + 1], bnd[e * 3 + 2]];
      for (const z of [T, 0])
        for (const v of [i, j]) {
          mapPt(map[t], xs[v], ys[v], z, 0, 0, 1);
          lput();
        }
    }
    for (let c = 0; c < corners.length; c += 2) {
      const [v, t] = [corners[c], corners[c + 1]];
      for (const z of [0, T]) {
        mapPt(map[t], xs[v], ys[v], z, 0, 0, 1);
        lput();
      }
    }
  }

  // номера гибов: середина зоны гиба, снаружи сгиба
  bends.forEach((b, i) => {
    if (b.parent < 0) {
      m.label.fill(NaN, i * 3, i * 3 + 3);
      return;
    }
    const x = b.ox + b.dx * (b.len / 2);
    const y = b.oy + b.dy * (b.len / 2);
    const outer = b.up ? 0 : T;
    mapPt(-1 - i, x, y, outer, 0, 0, b.up ? -1 : 1);
    const off = Math.max(T * 0.6, 1);
    m.label[i * 3] = P[0] + N[0] * off;
    m.label[i * 3 + 1] = P[1] + N[1] * off;
    m.label[i * 3 + 2] = P[2] + N[2] * off;
  });

  const bb = m.bbox;
  bb.set([Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity]);
  for (let q = 0; q < o; q += 3)
    for (let c = 0; c < 3; c++) {
      const v = pos[q + c];
      if (v < bb[c]) bb[c] = v;
      if (v > bb[c + 3]) bb[c + 3] = v;
    }
}
