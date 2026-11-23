// «Деталь без чертежа» (ui-spec §2.16): прямоугольная пластина с круглыми отверстиями — быстрая прикидка.
// Enter — «Добавить», Ctrl/⌘+Enter — «Добавить и ещё» (окно остаётся, название очищается).
// Имя и количество приходят из «+ Добавить деталь» (строки заявки без чертежа). Рядом с полями — эскиз пластины
// в пропорциях: видно, что размеры, отверстия и гибы введены как задумано.
import { useRef, useState, type FormEvent, type KeyboardEvent, type ReactElement } from 'react';
import { RectangleHorizontal } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button.tsx';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog.tsx';
import { Field, FieldGroup, FieldLabel } from '@/components/ui/field.tsx';
import { Input } from '@/components/ui/input.tsx';
import { Kbd } from '@/components/ui/kbd.tsx';
import { isEditable } from '@/components/common/dom.ts';
import { MaterialSelect } from '@/components/common/MaterialSelect.tsx';
import { NumInput } from '@/components/common/NumInput.tsx';
import { ThicknessPicker } from '@/components/common/ThicknessPicker.tsx';
import { n0, NBSP } from '@/format.ts';
import { manualPosition } from '@/order.ts';
import { importDefaults } from '@/pipeline.ts';
import { addManualPosition, closeDialog } from '@/store/actions.ts';
import { ensureOrderPrices } from '@/store/pipelineActions.ts';
import { getState, useStore } from '@/store/store.ts';
import type { DialogState } from '@/store/types.ts';
import { MOD } from './useShortcuts.ts';

type Prefill = Extract<DialogState, { kind: 'manual' }>['prefill'];

interface Form {
  name: string;
  materialId: string;
  thickness: number;
  qty: number;
  width: number;
  height: number;
  holes: number;
  holeD: number;
  bends: number;
}

function initialForm(prefill: Prefill): Form {
  const d = importDefaults(getState().order.positions);
  return {
    name: prefill?.name ?? '',
    materialId: d.materialId,
    thickness: d.thickness,
    qty: prefill?.qty && prefill.qty > 0 ? Math.round(prefill.qty) : 1,
    width: 200,
    height: 100,
    holes: 0,
    holeD: 10,
    bends: 0,
  };
}

const SKETCH_W = 160;
const SKETCH_H = 104;

/** Эскиз пластины: пропорции, отверстия сеткой (до 48 на эскизе), гибы — штрихами поперёк длинной стороны */
function PlateSketch({ w, h, holes, holeD, bends }: { w: number; h: number; holes: number; holeD: number; bends: number }): ReactElement {
  const pad = 12;
  const ww = Math.max(1, w);
  const hh = Math.max(1, h);
  const k = Math.min((SKETCH_W - 2 * pad) / ww, (SKETCH_H - 2 * pad) / hh);
  const pw = Math.max(6, ww * k);
  const ph = Math.max(6, hh * k);
  const x0 = (SKETCH_W - pw) / 2;
  const y0 = (SKETCH_H - ph) / 2;
  const n = Math.min(Math.max(0, Math.round(holes)), 48);
  // столбцов — по пропорциям пластины; если число отверстий делится — ровной сеткой (6 → 3×2, а не 4 + 2)
  const ideal = Math.sqrt((n * pw) / ph);
  let even = 1;
  for (let c = 1; c <= n; c++) if (n % c === 0 && Math.abs(c - ideal) < Math.abs(even - ideal)) even = c;
  const cols = !n ? 1 : Math.abs(even - ideal) <= ideal * 0.4 ? even : Math.min(n, Math.max(1, Math.round(ideal)));
  const rows = Math.max(1, Math.ceil(n / cols));
  // радиус — по масштабу, но не больше, чем позволяет сетка, и не меньше точки
  const r = Math.max(1.2, Math.min((holeD * k) / 2, (pw / cols) * 0.32, (ph / rows) * 0.32));
  const dots: { x: number; y: number }[] = [];
  for (let i = 0; i < n; i++) {
    const row = Math.floor(i / cols);
    const inRow = row === rows - 1 ? n - row * cols : cols; // последний ряд — по центру
    const col = i - row * cols + (cols - inRow) / 2;
    dots.push({ x: x0 + (pw * (col + 0.5)) / cols, y: y0 + (ph * (row + 0.5)) / rows });
  }
  const nb = Math.min(Math.max(0, Math.round(bends)), 8);
  const across = pw >= ph; // линии гиба поперёк длинной стороны
  const folds = Array.from({ length: nb }, (_, j) => (j + 1) / (nb + 1));
  return (
    <svg viewBox={`0 0 ${SKETCH_W} ${SKETCH_H}`} className="h-full w-full">
      <rect x={x0} y={y0} width={pw} height={ph} rx={2} className="fill-card stroke-foreground/55" strokeWidth={1.25} />
      {folds.map((f) =>
        across ? (
          <line key={f} x1={x0 + pw * f} y1={y0 + 2} x2={x0 + pw * f} y2={y0 + ph - 2} className="stroke-foreground/35" strokeWidth={1} strokeDasharray="3 2.5" />
        ) : (
          <line key={f} x1={x0 + 2} y1={y0 + ph * f} x2={x0 + pw - 2} y2={y0 + ph * f} className="stroke-foreground/35" strokeWidth={1} strokeDasharray="3 2.5" />
        ),
      )}
      {dots.map((d, i) => (
        <circle key={i} cx={d.x} cy={d.y} r={r} className="fill-surface stroke-foreground/50" strokeWidth={1} />
      ))}
    </svg>
  );
}

function ManualForm({ prefill }: { prefill: Prefill }): ReactElement {
  const [f, setF] = useState<Form>(() => initialForm(prefill));
  // последнее значение — сразу (Enter в числовом поле применяет его и тут же добавляет деталь)
  const latest = useRef(f);
  const nameRef = useRef<HTMLInputElement>(null);
  const set = (patch: Partial<Form>) => {
    latest.current = { ...latest.current, ...patch };
    setF(latest.current);
  };

  const add = (more: boolean) => {
    const v = latest.current;
    const p = manualPosition({ ...v, qty: Math.max(1, Math.round(v.qty)), holes: Math.max(0, Math.round(v.holes)), bends: Math.max(0, Math.round(v.bends)) });
    addManualPosition(p);
    ensureOrderPrices();
    if (more) {
      toast.success(`Добавлена деталь: ${p.name}`);
      set({ name: '' });
      nameRef.current?.focus();
    } else closeDialog();
  };

  const onSubmit = (e: FormEvent) => {
    e.preventDefault();
    add(false);
  };
  // Enter в поле — «Добавить»; Ctrl/⌘+Enter где угодно в форме — «Добавить и ещё».
  // Списки (материал, толщина) открываются в своих слоях — их Enter сюда не относится.
  const onKeyDown = (e: KeyboardEvent<HTMLFormElement>) => {
    if (e.key !== 'Enter' || e.nativeEvent.isComposing || !e.currentTarget.contains(e.target as Node)) return;
    const more = e.ctrlKey || e.metaKey;
    const field = (e.target as HTMLElement).tagName === 'INPUT';
    if (!more && !field) return;
    e.preventDefault();
    add(more);
  };

  const w = Math.round(f.width) || 0;
  const h = Math.round(f.height) || 0;
  return (
    <form onSubmit={onSubmit} onKeyDown={onKeyDown} className="flex flex-col gap-5">
      <FieldGroup className="gap-5">
        <div className="grid gap-4 sm:grid-cols-[minmax(0,1fr)_11rem]">
          <div className="flex flex-col gap-4">
            <Field>
              <FieldLabel htmlFor="manual-name">Название</FieldLabel>
              <Input id="manual-name" ref={nameRef} autoFocus value={f.name} placeholder={`Пластина ${w}×${h}`} onChange={(e) => set({ name: e.target.value })} />
            </Field>
            <div className="grid grid-cols-[minmax(0,1fr)_auto] gap-3">
              <Field>
                <FieldLabel>Материал</FieldLabel>
                <MaterialSelect value={f.materialId} onChange={(materialId) => set({ materialId })} className="w-full" />
              </Field>
              <Field>
                <FieldLabel>Толщина</FieldLabel>
                <ThicknessPicker materialId={f.materialId} value={f.thickness} onChange={(thickness) => set({ thickness })} className="min-w-28" />
              </Field>
            </div>
          </div>
          {/* эскиз — только для глаза: все значения есть в полях */}
          <figure aria-hidden className="flex flex-col rounded-xl bg-surface p-2 ring-1 ring-foreground/[0.05] ring-inset max-sm:hidden">
            <div className="min-h-0 flex-1 bg-dots">
              <PlateSketch w={f.width} h={f.height} holes={f.holes} holeD={f.holeD} bends={f.bends} />
            </div>
            <figcaption className="pt-1 text-center text-[0.6875rem] text-muted-foreground tabular-nums">
              {n0(w)} × {n0(h)}
              {NBSP}мм
            </figcaption>
          </figure>
        </div>
        <div className="grid grid-cols-3 gap-3">
          <Field>
            <FieldLabel>Ширина</FieldLabel>
            <NumInput aria-label="Ширина, мм" value={f.width} min={1} suffix="мм" onChange={(width) => set({ width })} />
          </Field>
          <Field>
            <FieldLabel>Длина</FieldLabel>
            <NumInput aria-label="Длина, мм" value={f.height} min={1} suffix="мм" onChange={(height) => set({ height })} />
          </Field>
          <Field>
            <FieldLabel>Кол-во</FieldLabel>
            <NumInput aria-label="Количество, шт" value={f.qty} min={1} suffix="шт" onChange={(qty) => set({ qty: Math.max(1, Math.round(qty)) })} />
          </Field>
        </div>
        <div className="grid grid-cols-3 gap-3">
          <Field>
            <FieldLabel>Отверстий</FieldLabel>
            <NumInput aria-label="Отверстий" value={f.holes} onChange={(holes) => set({ holes: Math.round(holes) })} />
          </Field>
          <Field>
            <FieldLabel>Ø отверстия</FieldLabel>
            <NumInput aria-label="Диаметр отверстия, мм" value={f.holeD} min={0.1} suffix="мм" onChange={(holeD) => set({ holeD })} />
          </Field>
          <Field>
            <FieldLabel>Гибов</FieldLabel>
            <NumInput aria-label="Гибов" value={f.bends} onChange={(bends) => set({ bends: Math.round(bends) })} />
          </Field>
        </div>
      </FieldGroup>
      <DialogFooter className="-mx-5 mt-1 -mb-5 gap-2 rounded-b-2xl bg-surface/70 px-5 py-4 sm:items-center">
        <Button type="button" variant="ghost" onClick={closeDialog} className="sm:mr-auto">
          Отмена
        </Button>
        <Button type="button" variant="outline" onClick={() => add(true)}>
          Добавить и ещё
          <Kbd className="ml-1 max-sm:hidden">{MOD} Enter</Kbd>
        </Button>
        <Button type="submit">
          Добавить
          <Kbd className="ml-1 bg-primary-foreground/15 text-primary-foreground ring-primary-foreground/15 max-sm:hidden">Enter</Kbd>
        </Button>
      </DialogFooter>
    </form>
  );
}

export function ManualDialog(): ReactElement | null {
  const dialog = useStore((s) => s.ui.dialog);
  if (dialog?.kind !== 'manual') return null;
  return (
    <Dialog open onOpenChange={(o) => !o && closeDialog()}>
      <DialogContent
        className="gap-5 sm:max-w-xl"
        onEscapeKeyDown={(e) => {
          // Esc в поле — сначала вернуть значение и уйти из поля, следующий Esc закроет окно
          if (!isEditable(e.target)) return;
          e.preventDefault();
          const el = e.target as HTMLElement;
          setTimeout(() => el.blur(), 0);
        }}
      >
        <DialogHeader className="flex-row items-start gap-3 pr-8">
          <span aria-hidden className="grid size-10 shrink-0 place-items-center rounded-xl bg-surface text-foreground/75 ring-1 ring-foreground/[0.06] ring-inset">
            <RectangleHorizontal className="size-5" />
          </span>
          <div className="flex flex-col gap-1">
            <DialogTitle className="text-lg tracking-[-0.015em]">Деталь без чертежа</DialogTitle>
            <DialogDescription className="text-[0.8125rem]">Прямоугольная пластина с круглыми отверстиями — для быстрой прикидки.</DialogDescription>
          </div>
        </DialogHeader>
        <ManualForm key={JSON.stringify(dialog.prefill ?? null)} prefill={dialog.prefill} />
      </DialogContent>
    </Dialog>
  );
}
