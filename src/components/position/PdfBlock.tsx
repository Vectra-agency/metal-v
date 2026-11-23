// Блок «Распознано из PDF» в карточке: вид и масштаб, штамп, сверка массы, исполнение по таблице, примечания,
// «Открыть чертёж и проверить» и габарит вручную (для сканов и деталей без контура).
import { useEffect, useRef, useState, type ReactElement } from 'react';
import { Button } from '@/components/ui/button.tsx';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select.tsx';
import { NumInput } from '@/components/common/NumInput.tsx';
import { StatusIcon } from '@/components/common/StatusIcon.tsx';
import { ChevronDown } from '@/components/common/icons.ts';
import { Ruler, ScanSearch } from 'lucide-react';
import type { PdfMeta } from '@/core/pdfAnalyze.ts';
import { kg, n1, NBSP } from '@/format.ts';
import { cn } from '@/lib/utils.ts';
import { manualPosition, type OrderPosition } from '@/order.ts';
import { geometryPatch, pdfCheck } from '@/pdfImport.ts';
import { editPosition, openDialog } from '@/store/actions.ts';
import { scaleLabel } from './PdfDrawingView.tsx';
import { Kv, KvGrid, Section } from './Section.tsx';

/** Предупреждения, которые снимает выбор вида/исполнения на чертеже */
export const VIEW_WARN = /таблица исполнений|Масштаб вида|обрывом/;

/** Сменить исполнение по таблице (как в старом PdfBlock.applyMeta) */
export function applyVariant(p: OrderPosition, m: PdfMeta): void {
  if (!p.pdf) return;
  const scan = !p.pdf.meta.base.outer.length;
  // обозначение позиции — как у выбранного исполнения
  const name = m.table && m.row >= 0 ? m.table.rows[m.row].designation : p.name;
  if (p.pdf.geometryFromPdf || scan) {
    editPosition(p.id, {
      ...geometryPatch(m, p),
      name,
      pdf: { ...p.pdf, meta: m, geometryFromPdf: true },
      warnings: p.warnings.filter((w) => !VIEW_WARN.test(w)),
    });
  } else editPosition(p.id, { name, pdf: { ...p.pdf, meta: m } });
}

// ---------- габарит вручную ----------

export interface ManualDimsProps {
  p: OrderPosition; // базовая позиция
  autoFocus: number; // меняется — поставить фокус в «Ширину»
  onDone?: () => void;
}

/** Прямоугольник по габариту с круглыми отверстиями — когда контур не распознался */
export function ManualDims({ p, autoFocus, onDone }: ManualDimsProps): ReactElement {
  const [dims, setDims] = useState({ width: Math.round(p.geom.width) || 0, height: Math.round(p.geom.height) || 0, holes: 0, holeD: 10 });
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!autoFocus) return;
    const t = setTimeout(() => {
      const el = box.current?.querySelector<HTMLInputElement>('input');
      el?.scrollIntoView({ block: 'center' });
      el?.focus();
      el?.select();
    }, 60);
    return () => clearTimeout(t);
  }, [autoFocus]);
  const apply = () => {
    const mp = manualPosition({ name: p.name, materialId: p.materialId, thickness: p.thickness, qty: p.qty, bends: p.bends, ...dims });
    editPosition(p.id, {
      geom: mp.geom,
      preview: mp.preview,
      bendLength: p.bendLength || mp.bendLength,
      ...(p.pdf ? { pdf: { ...p.pdf, geometryFromPdf: false } } : {}),
      warnings: p.warnings.filter((w) => !/скан|габарит|контур/i.test(w)),
    });
    onDone?.();
  };
  const field = 'flex flex-col gap-1.5 text-xs font-medium text-muted-foreground';
  return (
    <div ref={box} data-sheet-focus="dims" className="animate-fade-up space-y-3 rounded-xl bg-surface px-3.5 py-3 ring-1 ring-foreground/5 ring-inset">
      <p className="text-xs text-muted-foreground">Прямоугольник по габариту с круглыми отверстиями — если контур не распознался.</p>
      <div className="flex flex-wrap items-end gap-3">
        <label className={field}>
          Ширина
          <NumInput value={dims.width} suffix="мм" aria-label="Ширина, мм" onChange={(v) => setDims({ ...dims, width: v })} onEnter={() => {}} className="w-28" />
        </label>
        <label className={field}>
          Длина
          <NumInput value={dims.height} suffix="мм" aria-label="Длина, мм" onChange={(v) => setDims({ ...dims, height: v })} onEnter={() => {}} className="w-28" />
        </label>
        <label className={field}>
          Отверстий
          <NumInput value={dims.holes} aria-label="Отверстий" onChange={(v) => setDims({ ...dims, holes: Math.round(v) })} onEnter={() => {}} className="w-16" />
        </label>
        <label className={field}>
          Ø
          <NumInput value={dims.holeD} suffix="мм" aria-label="Диаметр отверстий, мм" onChange={(v) => setDims({ ...dims, holeD: v })} onEnter={() => {}} className="w-24" />
        </label>
        <Button disabled={!dims.width || !dims.height} onClick={apply} className="pointer-coarse:h-9">
          Применить габарит
        </Button>
      </div>
    </div>
  );
}

// ---------- блок PDF ----------

export interface PdfBlockProps {
  base: OrderPosition; // базовая: геометрия и PDF (их ИИ не меняет)
  pos: OrderPosition; // с предложениями ИИ: материал и толщина для сверки массы
  focusDims: number; // меняется — открыть «Габарит вручную» и поставить фокус
}

export function PdfBlock({ base, pos, focusDims }: PdfBlockProps): ReactElement | null {
  const pdf = base.pdf;
  const scan = !!pdf && !pdf.meta.base.outer.length;
  const [manual, setManual] = useState(scan || base.geom.netArea <= 0 || focusDims > 0);
  useEffect(() => {
    if (focusDims) setManual(true);
  }, [focusDims]);
  if (!pdf) return null;
  const meta = pdf.meta;
  const c = pdfCheck(pos);
  const heading = pdf.geometryFromPdf ? 'Распознано из PDF' : scan ? 'PDF-скан' : 'Данные из PDF';
  const mass = c && c.status !== 'unknown' ? c : null;
  return (
    <Section headingId="pdf-h" title={heading} className="text-sm">
      {!scan && !pdf.geometryFromPdf && <p className="-mt-1 text-[13px] text-muted-foreground">Контур — из DXF; из PDF взяты гибы, материал и масса для сверки.</p>}
      <KvGrid>
        {!scan && pdf.geometryFromPdf && (
          <Kv label="Вид">
            стр. {meta.page + 1}, масштаб {scaleLabel(meta.scale)} <span className="text-muted-foreground">({meta.scaleWhy})</span>
          </Kv>
        )}
        {(meta.title.materialText || meta.title.thickness) && (
          <Kv label="Штамп">
            {meta.title.materialText ?? '—'}
            {meta.title.thickness ? `, лист ${n1(meta.title.thickness)}${NBSP}мм` : ''}
          </Kv>
        )}
        {mass && (
          <Kv label="Масса" className={cn(mass.status === 'ok' ? 'text-ok' : mass.status === 'warn' ? 'text-warn' : 'text-danger')}>
            <span className="inline-flex items-start gap-1.5">
              <StatusIcon kind={mass.status === 'ok' ? 'ok' : mass.status === 'warn' ? 'check' : 'problem'} className="mt-0.5 shrink-0" />
              <span>
                по контуру {kg(mass.calc)}, по чертежу {kg(mass.drawing!)}
                {mass.status === 'ok' ? ' — совпадает' : ` — расхождение ${n1(Math.abs((mass.ratio! - 1) * 100))}${NBSP}%, проверьте вид и масштаб`}
                {mass.densityNote && <span className="text-muted-foreground"> ({mass.densityNote})</span>}
              </span>
            </span>
          </Kv>
        )}
        {meta.table && meta.table.rows.length > 0 && (
          <div className="contents">
            <dt className="text-[13px] leading-8 text-muted-foreground pointer-coarse:leading-9">Исполнение</dt>
            <dd data-sheet-focus="variant" className="min-w-0">
              <Select value={String(meta.row)} onValueChange={(v) => applyVariant(base, { ...meta, row: Number(v) })}>
                <SelectTrigger aria-label="Исполнение по таблице" className="w-full max-w-80">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent position="popper" align="start">
                  <SelectItem value="-1">как нарисовано</SelectItem>
                  {meta.table.rows.map((r, i) => (
                    <SelectItem key={i} value={String(i)}>
                      {r.designation}
                      {r.values.mass ? ` — ${n1(r.values.mass)}${NBSP}кг` : ''}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </dd>
          </div>
        )}
      </KvGrid>
      {pdf.notes.length > 0 && <p className="text-xs leading-relaxed text-muted-foreground">{pdf.notes.join('; ')}</p>}
      <div className="flex flex-wrap gap-2 pt-1">
        {!scan && (
          <Button variant="outline" onClick={() => openDialog({ kind: 'pdfReview', id: base.id })} className="pointer-coarse:h-9">
            <ScanSearch />
            Открыть чертёж и проверить
          </Button>
        )}
        <Button variant="ghost" aria-expanded={manual} onClick={() => setManual((v) => !v)} className="pointer-coarse:h-9">
          <Ruler />
          Габарит вручную
          <ChevronDown aria-hidden className={cn('size-3.5 opacity-60 transition-transform duration-200 ease-out-soft', manual && 'rotate-180')} />
        </Button>
      </div>
      {manual && <ManualDims p={base} autoFocus={focusDims} onDone={() => setManual(false)} />}
    </Section>
  );
}
