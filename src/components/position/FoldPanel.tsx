// 3D-вид гибов в карточке позиции: развёртка, согнутая по линиям гиба (src/fold.ts), в мм детали — вращать мышью
// или пальцем, колёсико — масштаб. Зоны гиба — цветами и номерами как на эскизе развёртки. Угол и направление каждого
// гиба задаёт человек (в DXF их нет; по умолчанию 90° вверх), внутренний радиус — по умолчанию толщина. «Согнуть» —
// анимация от развёртки к детали, ползунок — любая доля. Только показ: на цену не влияет. Модуль грузится отдельно
// (three.js — тяжёлый), только когда открыт вид «3D».
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { Focus, Play } from 'lucide-react';
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactElement } from 'react';
import { BufferAttribute, BufferGeometry, CanvasTexture, Color, SRGBColorSpace, type PerspectiveCamera } from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import type { BendSource } from '@/bends.ts';
import { ArrowDown, ArrowUp, TriangleAlert } from '@/components/common/icons.ts';
import { NumInput } from '@/components/common/NumInput.tsx';
import { bendColor } from '@/components/common/PartPreview.tsx';
import { Button } from '@/components/ui/button.tsx';
import { Slider } from '@/components/ui/slider.tsx';
import { useTheme } from '@/components/ui/theme.ts';
import { buildFold, fold, kFactor, type FoldModel, type FoldParam } from '@/fold.ts';
import { n0, NBSP } from '@/format.ts';
import { cn } from '@/lib/utils.ts';
import { BendNo } from './BendsSection.tsx';

/** Углы и радиус позиции — пока открыта страница (переключение «Развёртка / 3D» и другая позиция их не сбрасывают) */
interface FoldCfg {
  params: FoldParam[];
  radius: number | null; // null — по толщине
}
const saved = new Map<string, FoldCfg>();
const freshCfg = (n: number): FoldCfg => ({ params: Array.from({ length: n }, () => ({ angle: 90, up: true })), radius: null });

// ---------- цвета из токенов темы ----------

type Rgb = [number, number, number];

/** Любой цвет CSS (oklch из токенов) → sRGB 0…1: через пиксель холста */
function cssRgb(expr: string): Rgb {
  const c = document.createElement('canvas');
  c.width = c.height = 1;
  const ctx = c.getContext('2d', { willReadFrequently: true });
  if (!ctx) return [0.5, 0.5, 0.5];
  ctx.fillStyle = '#808080';
  ctx.fillStyle = expr;
  ctx.fillRect(0, 0, 1, 1);
  const d = ctx.getImageData(0, 0, 1, 1).data;
  return [d[0] / 255, d[1] / 255, d[2] / 255];
}
const mix = (a: Rgb, b: Rgb, k: number): Rgb => [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k];
const lin = (c: Rgb) => new Color().setRGB(c[0], c[1], c[2], SRGBColorSpace);

interface Palette {
  face: Color; // полки — светлый «металл» (как заливка эскиза)
  line: Color; // контур — цвет металла (как линия эскиза)
  bends: Color[];
  sky: Color;
  ground: Color;
}

function usePalette(n: number): Palette {
  const { resolvedTheme } = useTheme();
  return useMemo(() => {
    const css = getComputedStyle(document.documentElement);
    const v = (name: string) => css.getPropertyValue(name).trim();
    const dark = resolvedTheme === 'dark';
    const metal = cssRgb(v('--metal'));
    const face = mix(metal, cssRgb(v(dark ? '--muted-foreground' : '--card')), dark ? 0.6 : 0.68);
    return {
      face: lin(face),
      line: lin(dark ? mix(metal, [1, 1, 1], 0.25) : mix(metal, [0, 0, 0], 0.15)),
      bends: Array.from({ length: n }, (_, i) => lin(cssRgb(bendColor(i)))),
      sky: new Color(0xffffff),
      ground: lin(dark ? [0.35, 0.37, 0.42] : [0.62, 0.64, 0.68]),
    };
  }, [resolvedTheme, n]);
}

// ---------- сцена ----------

function labelTexture(i: number): CanvasTexture {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const ctx = c.getContext('2d')!;
  ctx.beginPath();
  ctx.arc(32, 32, 27, 0, Math.PI * 2);
  ctx.fillStyle = bendColor(i);
  ctx.fill();
  ctx.lineWidth = 4;
  ctx.strokeStyle = 'rgba(255,255,255,0.92)';
  ctx.stroke();
  ctx.fillStyle = '#fff';
  ctx.font = `600 ${i >= 9 ? 26 : 32}px "Inter Variable", system-ui, sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(String(i + 1), 32, 34);
  const t = new CanvasTexture(c);
  t.colorSpace = SRGBColorSpace;
  return t;
}

/** Номер гиба: кружок цвета зоны, всегда поверх детали, постоянного размера на экране */
function BendLabel({ i, at }: { i: number; at: [number, number, number] }): ReactElement {
  const tex = useMemo(() => labelTexture(i), [i]);
  useEffect(() => () => tex.dispose(), [tex]);
  const h = useThree((s) => s.size.height);
  const fov = useThree((s) => (s.camera as PerspectiveCamera).fov);
  const k = (22 / (h / 2)) * Math.tan((fov * Math.PI) / 360);
  return (
    <sprite position={at} scale={[k, k, 1]} renderOrder={10}>
      <spriteMaterial map={tex} depthTest={false} depthWrite={false} sizeAttenuation={false} transparent />
    </sprite>
  );
}

/** Вид «в три четверти» с этой стороны (в осях three.js: Y вверх) */
const VIEW_DIR = (() => {
  const d = [0.85, 0.8, 1.3];
  const L = Math.hypot(d[0], d[1], d[2]);
  return d.map((v) => v / L);
})();

/**
 * Расстояние камеры, при котором габарит детали (half — полуразмеры в осях детали: X, Y развёртки, Z вверх) целиком
 * виден с направления VIEW_DIR: по проекции 8 углов габарита на экран, с местом под плашки сверху и снизу.
 */
function fitDistance(half: number[], fovDeg: number, aspect: number): number {
  const d = VIEW_DIR;
  // правый и верхний векторы камеры (вверх — Y)
  const rx = d[2];
  const rz = -d[0];
  const rl = Math.hypot(rx, rz) || 1;
  const r = [rx / rl, 0, rz / rl];
  const u = [d[1] * r[2] - d[2] * r[1], d[2] * r[0] - d[0] * r[2], d[0] * r[1] - d[1] * r[0]];
  const tanV = Math.tan((fovDeg * Math.PI) / 360) * 0.64; // сверху — габарит, снизу — «Согнуть»
  const tanH = Math.tan((fovDeg * Math.PI) / 360) * aspect * 0.9;
  let dist = 0;
  for (const sx of [-1, 1])
    for (const sy of [-1, 1])
      for (const sz of [-1, 1]) {
        // ось детали (x, y, z) → three.js (x, z, −y)
        const c = [sx * half[0], sz * half[2], -sy * half[1]];
        const cr = c[0] * r[0] + c[1] * r[1] + c[2] * r[2];
        const cu = c[0] * u[0] + c[1] * u[1] + c[2] * u[2];
        const cd = c[0] * d[0] + c[1] * d[1] + c[2] * d[2];
        dist = Math.max(dist, cd + Math.abs(cr) / tanH, cd + Math.abs(cu) / tanV);
      }
  return Math.max(dist, 1);
}

/** Вращение вокруг детали; fitKey — вернуть вид «в три четверти» на всю деталь */
function Controls({ half, fitKey }: { half: number[]; fitKey: number }): null {
  const camera = useThree((s) => s.camera) as PerspectiveCamera;
  const dom = useThree((s) => s.gl.domElement);
  const invalidate = useThree((s) => s.invalidate);
  const size = useThree((s) => s.size);
  const [ctl, setCtl] = useState<OrbitControls | null>(null);
  const h = useRef(half);
  h.current = half;
  useEffect(() => {
    const c = new OrbitControls(camera, dom);
    c.enableDamping = true;
    c.dampingFactor = 0.12;
    c.screenSpacePanning = true;
    const on = () => invalidate();
    c.addEventListener('change', on);
    setCtl(c);
    return () => {
      c.removeEventListener('change', on);
      c.dispose();
    };
  }, [camera, dom, invalidate]);
  useFrame(() => {
    ctl?.update();
  });
  const aspect = size.width / Math.max(1, size.height);
  useLayoutEffect(() => {
    if (!ctl) return;
    const dist = fitDistance(h.current, camera.fov, aspect);
    const R = Math.hypot(h.current[0], h.current[1], h.current[2]);
    camera.position.set(VIEW_DIR[0] * dist, VIEW_DIR[1] * dist, VIEW_DIR[2] * dist);
    camera.near = Math.max(0.01, dist / 200);
    camera.far = dist * 30;
    camera.updateProjectionMatrix();
    ctl.target.set(0, 0, 0);
    ctl.minDistance = R * 0.25;
    ctl.maxDistance = dist * 6;
    ctl.update();
    invalidate();
  }, [ctl, fitKey, camera, invalidate, aspect]);
  return null;
}

function Part({ model, box, f, pal }: { model: FoldModel; box: number[]; f: number; pal: Palette }): ReactElement {
  const invalidate = useThree((s) => s.invalidate);
  const geo = useMemo(() => {
    const g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(model.pos, 3));
    g.setAttribute('normal', new BufferAttribute(model.nrm, 3));
    g.setAttribute('color', new BufferAttribute(new Float32Array(model.pos.length), 3));
    return g;
  }, [model]);
  const lines = useMemo(() => {
    const g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(model.line, 3));
    return g;
  }, [model]);
  useEffect(
    () => () => {
      geo.dispose();
      lines.dispose();
    },
    [geo, lines],
  );
  useLayoutEffect(() => {
    const col = geo.getAttribute('color') as BufferAttribute;
    const a = col.array as Float32Array;
    for (let v = 0; v < model.zone.length; v++) {
      const z = model.zone[v];
      const c = z < 0 ? pal.face : (pal.bends[z] ?? pal.face);
      a[v * 3] = c.r;
      a[v * 3 + 1] = c.g;
      a[v * 3 + 2] = c.b;
    }
    col.needsUpdate = true;
    invalidate();
  }, [geo, model, pal, invalidate]);
  // сгиб на долю f — до отрисовки (номера гибов читают точки отсюда)
  const labels = useMemo(() => {
    fold(model, f);
    return model.state.map((s, i) => (s.folded ? ([model.label[i * 3], model.label[i * 3 + 1], model.label[i * 3 + 2]] as [number, number, number]) : null));
  }, [model, f]);
  useLayoutEffect(() => {
    geo.getAttribute('position').needsUpdate = true;
    geo.getAttribute('normal').needsUpdate = true;
    geo.computeBoundingSphere();
    lines.getAttribute('position').needsUpdate = true;
    lines.computeBoundingSphere();
    invalidate();
  }, [geo, lines, labels, invalidate]);
  const c = [(box[0] + box[3]) / 2, (box[1] + box[4]) / 2, (box[2] + box[5]) / 2];
  return (
    // развёртка в XY, металл вверх по Z → в three.js «вверх» — Y; центр согнутой детали — в начале координат
    <group rotation-x={-Math.PI / 2}>
      <group position={[-c[0], -c[1], -c[2]]}>
        <mesh geometry={geo}>
          <meshStandardMaterial vertexColors metalness={0.15} roughness={0.6} polygonOffset polygonOffsetFactor={1} polygonOffsetUnits={1} />
        </mesh>
        <lineSegments geometry={lines}>
          <lineBasicMaterial color={pal.line} transparent opacity={0.75} />
        </lineSegments>
        {labels.map((p, i) => p && <BendLabel key={i} i={i} at={p} />)}
      </group>
    </group>
  );
}

// ---------- панель ----------

const easeInOut = (k: number) => (k < 0.5 ? 4 * k * k * k : 1 - (-2 * k + 2) ** 3 / 2);
const reducedMotion = () => typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
const mm = (v: number) => n0(Math.round(v));

export default function FoldPanel({ posId, src, thickness }: { posId: string; src: BendSource; thickness: number }): ReactElement {
  const n = src.lines.length;
  const [cfg, setCfg] = useState<FoldCfg>(() => {
    const s = saved.get(posId);
    return s && s.params.length === n ? s : freshCfg(n);
  });
  useEffect(() => {
    saved.set(posId, cfg);
  }, [posId, cfg]);
  const radius = cfg.radius ?? thickness;
  const setParam = (i: number, p: Partial<FoldParam>) => setCfg((c) => ({ ...c, params: c.params.map((x, j) => (j === i ? { ...x, ...p } : x)) }));

  const built = useMemo(() => {
    const pv = src.preview!;
    const model = buildFold({ outer: pv.outer, holes: pv.holes, bends: pv.bends, scale: src.scale, thickness, radius, params: cfg.params });
    return { model, box: Array.from(model.bbox) }; // габарит готовой детали (buildFold сгибает до конца)
  }, [src, thickness, radius, cfg.params]);
  const { model, box } = built;
  const half = [(box[3] - box[0]) / 2, (box[4] - box[1]) / 2, (box[5] - box[2]) / 2];
  const pal = usePalette(n);

  const [f, setF] = useState(1);
  const [fitKey, setFitKey] = useState(0);
  const raf = useRef(0);
  useEffect(() => () => cancelAnimationFrame(raf.current), []);
  const play = () => {
    cancelAnimationFrame(raf.current);
    if (reducedMotion()) return setF(1);
    const t0 = performance.now();
    const step = (now: number) => {
      const k = Math.min(1, (now - t0) / 1800);
      setF(easeInOut(k));
      if (k < 1) raf.current = requestAnimationFrame(step);
    };
    setF(0);
    raf.current = requestAnimationFrame(step);
  };

  const unfolded = model.state.map((s, i) => ({ ...s, i })).filter((s) => !s.folded);
  const size = [box[3] - box[0], box[4] - box[1], box[5] - box[2]];

  return (
    <div className="space-y-3">
      <div className="relative h-72 overflow-hidden rounded-xl bg-surface ring-1 ring-foreground/5 ring-inset sm:h-80">
        <Canvas
          flat
          dpr={[1, 2]}
          frameloop="demand"
          camera={{ fov: 35, near: 1, far: 100000 }}
          gl={{ antialias: true, alpha: true }}
          role="img"
          aria-label={`3D-вид детали после гибки, габарит ${mm(size[0])} × ${mm(size[1])} × ${mm(size[2])} мм`}
        >
          <hemisphereLight args={[pal.sky, pal.ground, 1.7]} />
          <directionalLight position={[2, 3, 2.5]} intensity={1.5} />
          <directionalLight position={[-2.5, 1, -1.5]} intensity={0.55} />
          <Controls half={half} fitKey={fitKey} />
          <Part model={model} box={box} f={f} pal={pal} />
        </Canvas>
        <div className="pointer-events-none absolute top-2 left-2 rounded-md bg-card/85 px-2 py-1 text-xs text-muted-foreground shadow-2xs ring-1 ring-foreground/6 backdrop-blur-sm">
          Габарит после гибки{' '}
          <b className="font-medium text-foreground tabular-nums">
            {mm(size[0])}
            {NBSP}×{NBSP}
            {mm(size[1])}
            {NBSP}×{NBSP}
            {mm(size[2])}
            {NBSP}мм
          </b>
        </div>
        <Button
          type="button"
          variant="ghost"
          size="icon-sm"
          className="absolute top-1.5 right-1.5 bg-card/85 shadow-2xs ring-1 ring-foreground/6 backdrop-blur-sm"
          onClick={() => setFitKey((k) => k + 1)}
          title="Показать деталь целиком"
          aria-label="Показать деталь целиком"
        >
          <Focus />
        </Button>
        <div className="absolute inset-x-2 bottom-2 flex items-center gap-3 rounded-lg bg-card/85 py-1 pr-3 pl-1 shadow-2xs ring-1 ring-foreground/6 backdrop-blur-sm">
          <Button type="button" variant="ghost" size="sm" onClick={play}>
            <Play />
            Согнуть
          </Button>
          <Slider
            value={[Math.round(f * 100)]}
            onValueChange={([v]) => {
              cancelAnimationFrame(raf.current);
              setF(v / 100);
            }}
            min={0}
            max={100}
            step={1}
            aria-label="Сколько согнуто, %"
            className="flex-1"
          />
          <span className="w-9 text-right text-xs text-muted-foreground tabular-nums">{Math.round(f * 100)}%</span>
        </div>
      </div>

      <ol className="flex flex-wrap gap-1.5" aria-label="Угол и направление гибов">
        {cfg.params.map((p, i) => {
          const off = !model.state[i]?.folded;
          return (
            <li key={i} className={cn('inline-flex h-8 items-center gap-1 rounded-full bg-surface pr-1 pl-1 ring-1 ring-foreground/5 ring-inset', off && 'opacity-60')}>
              <BendNo i={i} />
              <button
                type="button"
                onClick={() => setParam(i, { up: !p.up })}
                className="focus-ring inline-flex h-6 items-center gap-0.5 rounded-full px-1.5 text-[13px] text-muted-foreground transition-colors hover:bg-foreground/[0.06] hover:text-foreground"
                aria-label={`Гиб ${i + 1}: ${p.up ? 'вверх' : 'вниз'} — сменить направление`}
                title="Сменить направление"
              >
                {p.up ? <ArrowUp aria-hidden className="size-3.5" /> : <ArrowDown aria-hidden className="size-3.5" />}
                {p.up ? 'вверх' : 'вниз'}
              </button>
              <NumInput value={p.angle} onChange={(v) => setParam(i, { angle: v })} min={0} max={180} suffix="°" size="sm" className="w-[4.25rem]" aria-label={`Угол гиба ${i + 1}, градусов`} />
            </li>
          );
        })}
      </ol>

      <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-[13px] text-muted-foreground">
        <span className="inline-flex items-center gap-2">
          Внутренний радиус
          <NumInput value={radius} onChange={(v) => setCfg((c) => ({ ...c, radius: v }))} min={0} max={200} suffix="мм" size="sm" className="w-20" aria-label="Внутренний радиус гиба, мм" />
        </span>
        <span className="tabular-nums" title="Где нейтральный слой: доля толщины от внутренней стороны гиба (DIN 6935)">
          K-фактор {String(Math.round(kFactor(radius, thickness) * 100) / 100).replace('.', ',')}
        </span>
        {(cfg.radius != null || cfg.params.some((p) => p.angle !== 90 || !p.up)) && (
          <Button type="button" variant="ghost" size="sm" className="-ml-1.5" onClick={() => setCfg(freshCfg(n))}>
            Сбросить
          </Button>
        )}
      </div>

      {unfolded.length > 0 && (
        <ul className="space-y-1.5 text-[13px]" aria-label="Гибы, не согнутые в 3D">
          {unfolded.map((u) => (
            <li key={u.i} className="flex items-start gap-2 text-muted-foreground">
              <TriangleAlert aria-hidden className="mt-0.5 size-3.5 shrink-0 text-warn" />
              <span>
                Гиб {u.i + 1}: {u.why}
              </span>
            </li>
          ))}
        </ul>
      )}

      <p className="text-xs text-muted-foreground">
        Угла и направления гиба в файлах нет — по умолчанию 90° вверх; поставьте как на чертеже. Размеры — из развёртки и толщины {String(thickness).replace('.', ',')}
        {NBSP}мм. Только для наглядности: на цену не влияет.
      </p>
    </div>
  );
}
