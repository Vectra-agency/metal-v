// Тесты 3D-гибки развёртки: node scripts/test-fold.ts
// Швеллер, Z-профиль, коробка «крестом», гиб не до края, линия гиба через отверстие, масштаб вида PDF:
// габарит согнутой детали по формулам (зона гиба BA = θ·(R + K·T)), замкнутость сетки, объём, нормали,
// развёртка при f = 0, весь путь DXF → эскиз позиции → 3D, скорость на «тяжёлом» эскизе.
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { bendSource } from '../src/bends.ts';
import { buildFold, fold, kFactor, type FoldInput, type FoldModel } from '../src/fold.ts';
import { makePreview, positionFromDxf } from '../src/order.ts';
import { parseDxf } from '../src/core/dxf.ts';
import { analyze } from '../src/core/geometry.ts';

let passed = 0;
const failed: string[] = [];
async function test(name: string, fn: () => unknown) {
  try {
    await fn();
    passed++;
    console.log(`  ✓ ${name}`);
  } catch (e) {
    failed.push(name);
    console.log(`  ✗ ${name}\n    ${String((e as Error).stack ?? e).split('\n').slice(0, 12).join('\n    ')}`);
  }
}

const rect = (x0: number, y0: number, x1: number, y1: number) => [x0, y0, x1, y0, x1, y1, x0, y1];
const circle = (cx: number, cy: number, r: number, n = 48) => Array.from({ length: n }, (_, i) => [cx + r * Math.cos((2 * Math.PI * i) / n), cy + r * Math.sin((2 * Math.PI * i) / n)]).flat();
const up90 = { angle: 90, up: true };
const base = (o: Partial<FoldInput>): FoldInput => ({ outer: [], holes: [], bends: [], scale: 1, thickness: 2, radius: 2, params: [], ...o });
const size = (m: FoldModel) => [m.bbox[3] - m.bbox[0], m.bbox[4] - m.bbox[1], m.bbox[5] - m.bbox[2]];
const near = (a: number, b: number, tol = 0.01, what = '') => assert.ok(Math.abs(a - b) <= tol, `${what} ${a} ≠ ${b} (±${tol})`);

/** Сетка замкнута: каждое ребро — ровно у двух треугольников (нет щелей и Т-стыков) */
function watertight(m: FoldModel): void {
  const key = (i: number) => `${Math.round(m.pos[i] * 100)},${Math.round(m.pos[i + 1] * 100)},${Math.round(m.pos[i + 2] * 100)}`;
  const edges = new Map<string, number>();
  for (let t = 0; t < m.pos.length; t += 9) {
    const k = [key(t), key(t + 3), key(t + 6)];
    if (k[0] === k[1] || k[1] === k[2] || k[0] === k[2]) continue; // щепка тоньше 0,01 мм — после округления вырождена
    for (let e = 0; e < 3; e++) {
      const [a, b] = [k[e], k[(e + 1) % 3]];
      const ek = a < b ? `${a}|${b}` : `${b}|${a}`;
      edges.set(ek, (edges.get(ek) ?? 0) + 1);
    }
  }
  const bad = [...edges].filter(([, n]) => n !== 2);
  assert.equal(bad.length, 0, `незамкнутых рёбер: ${bad.length}, например ${bad.slice(0, 3).map((x) => x.join(' ×')).join('; ')}`);
}

/** Объём замкнутой сетки (теорема о дивергенции) */
function volume(m: FoldModel): number {
  let v = 0;
  const p = m.pos;
  for (let t = 0; t < p.length; t += 9) {
    const [ax, ay, az, bx, by, bz, cx, cy, cz] = p.slice(t, t + 9);
    v += (ax * (by * cz - bz * cy) - ay * (bx * cz - bz * cx) + az * (bx * cy - by * cx)) / 6;
  }
  return v;
}

const T = 2;
const R = 2;
const K = kFactor(R, T);
const w90 = ((Math.PI / 2) * (R + K * T)) / 2; // полуширина зоны гиба 90° на развёртке
// объём зоны гиба: на развёртке 2w·T·L; согнутая — N полосок-трапеций по δ = θ/N (дуга хордами):
// (2R + T)·T·sin δ / 2 каждая; итог больше на ≈ θ·T²·(½ − K)·L (K < ½ — металл утоняется) и меньше на sin δ / δ
const dVol = (theta: number, L: number, N = 12) => (N * (2 * R + T) * T * Math.sin(theta / N)) / 2 * L - theta * (R + K * T) * T * L;

console.log('\n3D-гибка развёртки');

await test('K-фактор по DIN 6935: R = T → 0,325; пределы 0,25…0,5', () => {
  near(kFactor(2, 2), 0.325, 1e-9);
  assert.equal(kFactor(0.1, 2), 0.25);
  assert.equal(kFactor(100, 2), 0.5);
});

await test('швеллер 100×100, гибы на 20 и 80 вверх по 90°: габарит, объём, замкнутость, нормали', () => {
  const m = buildFold(base({ outer: [rect(0, 0, 100, 100)], bends: [[0, 20, 100, 20], [0, 80, 100, 80]], params: [up90, up90] }));
  assert.deepEqual(m.state, [{ folded: true }, { folded: true }]);
  const [sx, sy, sz] = size(m);
  near(sx, 100, 1e-3, 'длина');
  near(sy, 60 - 2 * w90 + 2 * (R + T), 1e-3, 'ширина снаружи');
  near(sz, 20 - w90 + R + T, 1e-3, 'высота полок снаружи');
  near(m.bbox[2], 0, 1e-4, 'основание на месте');
  watertight(m);
  near(volume(m), 100 * 100 * T + 2 * dVol(Math.PI / 2, 100), 0.05, 'объём');
  for (let i = 0; i < m.nrm.length; i += 3) near(Math.hypot(m.nrm[i], m.nrm[i + 1], m.nrm[i + 2]), 1, 1e-4, 'длина нормали');
  // номера гибов — снаружи сгиба, у середины линии
  near(m.label[0], 50, 1e-3);
  assert.ok(m.label[1] < 20 && m.label[2] < 3, `номер 1 снаружи: ${[...m.label.slice(0, 3)]}`);
});

await test('f = 0 — плоская развёртка 100×100×T; f = ½ — полки на полпути', () => {
  const m = buildFold(base({ outer: [rect(0, 0, 100, 100)], bends: [[0, 20, 100, 20], [0, 80, 100, 80]], params: [up90, up90] }));
  fold(m, 0);
  const [sx, sy, sz] = size(m);
  near(sx, 100, 1e-6);
  near(sy, 100, 1e-6);
  near(sz, T, 1e-6);
  watertight(m);
  fold(m, 0.5);
  const h = size(m)[2];
  assert.ok(h > T + 5 && h < 20 - w90 + R + T, `высота на полпути ${h}`);
  watertight(m);
});

await test('Z-профиль: первый гиб вверх, второй вниз', () => {
  const m = buildFold(base({ outer: [rect(0, 0, 100, 100)], bends: [[0, 20, 100, 20], [0, 80, 100, 80]], params: [up90, { angle: 90, up: false }] }));
  const hUp = 20 - w90 + R + T;
  near(m.bbox[5], hUp, 1e-3, 'верх');
  near(m.bbox[2], T - hUp, 1e-3, 'низ');
  watertight(m);
});

await test('угол 45° и 180° (загиб): габарит по формуле, сетка замкнута', () => {
  const th = Math.PI / 4;
  const w = (th * (R + K * T)) / 2;
  const m = buildFold(base({ outer: [rect(0, 0, 100, 60)], bends: [[0, 20, 100, 20]], params: [{ angle: 45, up: true }] }));
  // основание — большая полка (20…60), поднимается узкая: 20 без половины зоны; верх — внутренний край на конце
  const flange = 20 - w;
  const cz = T + R; // центр дуги над началом зоны
  const topZ = cz - R * Math.cos(th) + flange * Math.sin(th); // внутренняя сторона (z = T) на конце полки
  near(m.bbox[5], topZ, 1e-3, 'верх при 45°');
  watertight(m);
  const hem = buildFold(base({ outer: [rect(0, 0, 100, 60)], bends: [[0, 20, 100, 20]], params: [{ angle: 180, up: true }] }));
  near(hem.bbox[5], 2 * (R + T), 1e-3, 'загиб: две толщины + 2R');
  watertight(hem);
});

await test('коробка «крестом»: 4 гиба вверх — короб 280×180, высота 60', () => {
  const cross = [60, 0, 340, 0, 340, 60, 400, 60, 400, 240, 340, 240, 340, 300, 60, 300, 60, 240, 0, 240, 0, 60, 60, 60];
  const m = buildFold(
    base({
      outer: [cross],
      holes: [circle(200, 150, 10)],
      bends: [[60, 60, 340, 60], [60, 240, 340, 240], [60, 60, 60, 240], [340, 60, 340, 240]],
      params: [up90, up90, up90, up90],
    }),
  );
  assert.ok(m.state.every((s) => s.folded), JSON.stringify(m.state));
  const [sx, sy, sz] = size(m);
  near(sx, 280 - 2 * w90 + 2 * (R + T), 1e-3, 'длина');
  near(sy, 180 - 2 * w90 + 2 * (R + T), 1e-3, 'ширина');
  near(sz, 60 - w90 + R + T, 1e-3, 'высота');
  // без разгрузки углов полки в углах сходятся — сетка там перекрывается; щелей нет — проверяем на развёртке
  fold(m, 0);
  watertight(m);
});

await test('гиб не до края — не сгибается, с причиной; линия через отверстие — сгибается', () => {
  const short = buildFold(base({ outer: [rect(0, 0, 200, 100)], bends: [[100, 0, 100, 60]], params: [up90] }));
  assert.equal(short.state[0].folded, false);
  assert.match(short.state[0].why!, /не отделяет полку/);
  near(size(short)[2], T, 1e-6, 'осталась плоской');
  watertight(short);
  const hole = buildFold(base({ outer: [rect(0, 0, 300, 200)], holes: [circle(150, 100, 10)], bends: [[0, 100, 300, 100]], params: [up90] }));
  assert.equal(hole.state[0].folded, true);
  near(size(hole)[2], 100 - w90 + R + T, 1e-3);
  watertight(hole);
  // линия вне контура
  const out = buildFold(base({ outer: [rect(0, 0, 100, 100)], bends: [[0, 150, 100, 150]], params: [up90] }));
  assert.match(out.state[0].why!, /вне контура/);
});

await test('масштаб вида PDF: эскиз 1:10 даёт те же мм', () => {
  const m = buildFold(base({ outer: [rect(0, 0, 10, 10)], bends: [[0, 2, 10, 2], [0, 8, 10, 8]], params: [up90, up90], scale: 10 }));
  near(size(m)[1], 60 - 2 * w90 + 2 * (R + T), 1e-3);
});

await test('DXF → эскиз позиции → 3D: швеллер из файла, номера гибов как на эскизе', () => {
  const g = (pairs: (string | number)[]) => pairs.map(String).join('\n') + '\n';
  const L = (x1: number, y1: number, x2: number, y2: number, layer = '0') => g(['0', 'LINE', '8', layer, '10', x1, '20', y1, '30', 0, '11', x2, '21', y2, '31', 0]);
  const body = L(0, 0, 300, 0) + L(300, 0, 300, 160) + L(300, 160, 0, 160) + L(0, 160, 0, 0) + L(0, 40, 300, 40, 'BEND') + L(0, 120, 300, 120, 'BEND');
  const text = g(['0', 'SECTION', '2', 'HEADER', '9', '$INSUNITS', '70', 4, '0', 'ENDSEC', '0', 'SECTION', '2', 'ENTITIES']) + body + g(['0', 'ENDSEC', '0', 'EOF']);
  const p = positionFromDxf(new TextEncoder().encode(text).buffer as ArrayBuffer, 'U st3 s2mm.dxf', { materialId: 'st3', thickness: 2 });
  const src = bendSource(p)!;
  assert.equal(src.kind, 'dxf');
  assert.equal(src.scale, 1);
  const m = buildFold({ ...src.preview!, scale: src.scale, thickness: p.thickness, radius: p.thickness, params: src.lines.map(() => up90) });
  assert.ok(m.state.every((s) => s.folded));
  near(size(m)[1], 80 - 2 * w90 + 2 * (R + T), 0.05, 'ширина');
  near(size(m)[2], 40 - w90 + R + T, 0.05, 'высота');
});

await test('тяжёлый эскиз (19 линий гиба, 6 отверстий): строится быстро, без NaN', () => {
  // чертёж листа А4 из задачи #2: позицией он теперь блокируется и гибов не имеет, поэтому эскиз — из сырого разбора:
  // рамка — «деталь», линии штампа — 19 «гибов»
  const f = new URL('../../projects/6/ngen_037_1_70_504_dxf.dxf', import.meta.url).pathname;
  if (!existsSync(f)) return console.log('    (нет файла — пропуск)');
  const b = readFileSync(f);
  const p = positionFromDxf(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer, 'x.dxf', { materialId: 'st3', thickness: 2 });
  const raw = makePreview(analyze(parseDxf(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer)));
  assert.equal(raw.bends.length, 19);
  const src = bendSource({ ...p, preview: raw, bendLengths: undefined, bendsFrom: 'dxf' })!;
  const t0 = performance.now();
  const m = buildFold({ ...src.preview!, scale: src.scale, thickness: 2, radius: 2, params: src.lines.map(() => up90) });
  const t1 = performance.now();
  fold(m, 0.5);
  const t2 = performance.now();
  console.log(`    ${m.triCount} треугольников, построение ${Math.round(t1 - t0)} мс, сгиб ${Math.round(t2 - t1)} мс, согнуто ${m.state.filter((s) => s.folded).length} из ${m.state.length}`);
  assert.ok(t1 - t0 < 1500 && t2 - t1 < 200, 'слишком медленно');
  assert.ok(m.pos.every(Number.isFinite) && m.nrm.every(Number.isFinite));
});

console.log(`\n${passed} прошло, ${failed.length} не прошло`);
if (failed.length) process.exit(1);
