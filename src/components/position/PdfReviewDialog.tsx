// «Проверка чертежа»: страница PDF с найденными видами (синие), выбранный — оранжевый; щелчок по виду, масштаб
// и исполнение пересчитывают контур; «Применить» записывает геометрию с чертежа в позицию (порт PdfReview.tsx).
// Слева — лист на «столе» (страницы — переключателем внизу), справа — панель: как выбрать, масштаб, исполнение, итог.
import { useEffect, useMemo, useRef, useState, type ReactElement } from 'react';
import { effectivePositions } from '@/ai/apply.ts';
import { Button } from '@/components/ui/button.tsx';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog.tsx';
import { Kbd } from '@/components/ui/kbd.tsx';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select.tsx';
import { Skeleton } from '@/components/ui/skeleton.tsx';
import { Spinner } from '@/components/ui/spinner.tsx';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip.tsx';
import { StatusIcon } from '@/components/common/StatusIcon.tsx';
import { Info, X } from '@/components/common/icons.ts';
import { FileQuestionMark, MousePointerClick } from 'lucide-react';
import { buildGeometry, STD_SCALES, type PdfMeta } from '@/core/pdfAnalyze.ts';
import { kg, m as meters, n0, n1, n2, NBSP } from '@/format.ts';
import { cn } from '@/lib/utils.ts';
import type { OrderPosition } from '@/order.ts';
import { geometryPatch, pdfCheck, reanalyze, renderPage, repick, type Reanalysis } from '@/pdfImport.ts';
import { closeDialog, editPosition } from '@/store/actions.ts';
import { useStore } from '@/store/store.ts';
import { massPct } from '@/components/positions/PdfBadge.tsx';
import { VIEW_WARN } from './PdfBlock.tsx';
import { scaleLabel, useRenderQueue } from './PdfDrawingView.tsx';
import { Segmented } from './Segmented.tsx';

const MASS_TONE = { ok: 'text-ok', warn: 'text-warn', bad: 'text-danger', unknown: '' } as const;
const MASS_ICON = { ok: 'ok', warn: 'check', bad: 'problem' } as const;

/** Образец обводки вида для легенды */
function Swatch({ tone }: { tone: 'found' | 'chosen' }): ReactElement {
  return (
    <span
      aria-hidden
      className={cn('inline-block h-3 w-4 shrink-0 rounded-[3px] border-[1.5px]', tone === 'chosen' ? 'border-cut bg-cut/25' : 'border-metal bg-metal/10')}
    />
  );
}

function Fact({ label, children, className }: { label: string; children: ReactElement | string | number; className?: string }): ReactElement {
  return (
    <div className="flex items-baseline justify-between gap-3 py-1.5">
      <dt className="text-muted-foreground">{label}</dt>
      <dd className={cn('text-right font-medium tabular-nums', className)}>{children}</dd>
    </div>
  );
}

function Review({ base, pos }: { base: OrderPosition; pos: OrderPosition }): ReactElement {
  const pdf = base.pdf!;
  const [re, setRe] = useState<Reanalysis | null | undefined>(undefined); // undefined — разбирается, null — файла нет
  const [meta, setMeta] = useState<PdfMeta>(pdf.meta);
  const [cand, setCand] = useState(-1);
  const [page, setPage] = useState(pdf.meta.page);
  const [paper, setPaper] = useState<{ w: number; h: number } | null>(null);
  const [hover, setHover] = useState(-1);
  const canvas = useRef<HTMLCanvasElement>(null);
  const wrap = useRef<HTMLDivElement>(null);
  const queue = useRenderQueue();

  // повторный разбор файла: все найденные виды; какой из них выбран сейчас
  useEffect(() => {
    let alive = true;
    reanalyze(base)
      .then((r) => {
        if (!alive) return;
        setRe(r);
        if (r) {
          const b = pdf.meta.base.bbox;
          setCand(r.an.candidates.findIndex((c) => c.page === pdf.meta.page && Math.abs(c.bbox.minX - b.minX) < 0.05 && Math.abs(c.bbox.minY - b.minY) < 0.05));
        }
      })
      .catch(() => alive && setRe(null));
    return () => {
      alive = false;
    };
    // один раз на открытие (диалог пересоздаётся для каждой позиции)
  }, []);

  useEffect(() => {
    if (!canvas.current || !wrap.current) return;
    let alive = true;
    const c = canvas.current;
    const w = Math.min(1400, Math.max(320, wrap.current.clientWidth - 48));
    setPaper(null);
    queue(() => renderPage(pdf.fileKey, page, c, w))
      .then((r) => alive && setPaper(r))
      .catch(() => alive && setPaper(null));
    return () => {
      alive = false;
    };
  }, [pdf.fileKey, page]);

  const pages = useMemo(() => (re ? re.pages.map((x) => x.index) : [pdf.meta.page]), [re, pdf.meta.page]);
  const g = useMemo(() => (meta.base.outer.length ? buildGeometry(meta) : null), [meta]);
  const check = g ? pdfCheck({ ...pos, geom: { ...pos.geom, netArea: g.netArea }, pdf: { ...pdf, meta } }) : null;
  const scales = [...new Set([meta.scale, ...STD_SCALES])].sort((a, b) => a - b);

  const choose = (i: number, scale?: number) => {
    if (!re) return;
    setCand(i);
    setMeta(repick(re, { ...base, pdf: { ...pdf, meta } }, i, scale));
  };
  const apply = () => {
    editPosition(base.id, {
      ...geometryPatch(meta, base),
      source: 'pdf',
      pdf: { ...pdf, meta, geometryFromPdf: true },
      warnings: base.warnings.filter((w) => !VIEW_WARN.test(w)),
    });
    closeDialog();
  };

  return (
    <>
      {/* слева — чертёж на «столе» */}
      <div className="relative flex min-h-0 min-w-0 flex-col bg-surface">
        <div ref={wrap} className={cn('bg-dots relative min-h-0 flex-1 overflow-auto p-6 max-md:p-4', pages.length > 1 && 'pb-20 max-md:pb-20')}>
          {re === null && (
            <div className="mx-auto mb-4 flex max-w-md items-start gap-2 rounded-xl bg-warn-soft px-3.5 py-2.5 text-sm text-warn ring-1 ring-warn/25 ring-inset">
              <FileQuestionMark aria-hidden className="mt-0.5 size-4 shrink-0" />
              Файл PDF не сохранён в браузере — перетащите его ещё раз, чтобы открыть чертёж.
            </div>
          )}
          <div className="relative mx-auto w-fit overflow-hidden rounded-sm bg-white shadow-lg ring-1 ring-black/10">
            <canvas ref={canvas} className="block" />
            {!paper && re !== null && <Skeleton className="absolute inset-0 min-h-64 min-w-80 rounded-none" />}
            {paper && re && (
              <svg viewBox={`0 0 ${paper.w} ${paper.h}`} className="absolute inset-0 size-full" role="group" aria-label="Найденные виды">
                <g transform={`matrix(1 0 0 -1 0 ${paper.h})`}>
                  {re.an.candidates.map((c, i) =>
                    c.page !== page ? null : (
                      <path
                        key={i}
                        d={'M' + c.part.outer.pts.map((v) => `${v.x} ${v.y}`).join('L') + 'Z'}
                        role="button"
                        tabIndex={0}
                        aria-label={`Вид ${i + 1}${i === cand ? ' (выбран)' : ''}: считать по нему`}
                        aria-pressed={i === cand}
                        className={cn(
                          'cursor-pointer outline-none transition-[fill] duration-150',
                          i === cand ? 'fill-cut/25 stroke-cut' : i === hover ? 'fill-metal/25 stroke-metal' : 'fill-metal/10 stroke-metal',
                          'focus-visible:stroke-ring',
                        )}
                        strokeWidth={i === cand ? 2 : 1.5}
                        vectorEffect="non-scaling-stroke"
                        onMouseEnter={() => setHover(i)}
                        onMouseLeave={() => setHover(-1)}
                        onClick={() => choose(i)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' || e.key === ' ') {
                            e.preventDefault();
                            choose(i);
                          }
                        }}
                      >
                        <title>Вид {i + 1}: щёлкните, чтобы считать по нему</title>
                      </path>
                    ),
                  )}
                </g>
              </svg>
            )}
          </div>
        </div>
        {pages.length > 1 && (
          // страницы — плавающий переключатель над листом
          <div className="pointer-events-none absolute inset-x-0 bottom-4 flex justify-center px-4">
            <div className="pointer-events-auto rounded-lg shadow-lg">
              <Segmented
                label="Страница"
                value={String(page)}
                onChange={(v) => setPage(Number(v))}
                items={pages.map((i) => ({ value: String(i), label: `стр. ${i + 1}` }))}
                className="ring-foreground/10"
              />
            </div>
          </div>
        )}
      </div>

      {/* справа — выбор и факты */}
      <aside className="flex min-h-0 flex-col border-l border-border/70 bg-popover max-md:border-t max-md:border-l-0">
        <div className="flex items-start gap-2 border-b border-border/70 px-5 pt-4 pb-3.5">
          <div className="min-w-0 flex-1">
            <DialogTitle className="text-[17px] leading-6 font-semibold tracking-tight">Проверка чертежа</DialogTitle>
            <DialogDescription className="mt-0.5 truncate text-xs" title={pdf.meta.fileName}>
              {pdf.meta.fileName}
            </DialogDescription>
          </div>
          <Tooltip>
            <TooltipTrigger asChild>
              <Button size="icon-sm" variant="ghost" aria-label="Закрыть" onClick={closeDialog} className="-mr-1.5 text-muted-foreground hover:text-foreground">
                <X />
              </Button>
            </TooltipTrigger>
            <TooltipContent side="bottom">
              Закрыть <Kbd>Esc</Kbd>
            </TooltipContent>
          </Tooltip>
        </div>
        <div className="min-h-0 flex-1 space-y-5 overflow-y-auto px-5 py-4 text-sm">
          <div className="space-y-2.5">
            <p className="flex items-start gap-2 leading-relaxed">
              <MousePointerClick aria-hidden className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
              <span>
                Синим обведены найденные виды, выбранный — залит оранжевым. Если программа взяла не тот вид, щёлкните нужный на чертеже.
              </span>
            </p>
            <div className="flex flex-wrap gap-x-4 gap-y-1 pl-6 text-xs text-muted-foreground">
              <span className="inline-flex items-center gap-1.5">
                <Swatch tone="found" />
                найденный вид
              </span>
              <span className="inline-flex items-center gap-1.5">
                <Swatch tone="chosen" />
                выбран — по нему расчёт
              </span>
            </div>
          </div>
          {re === undefined && (
            <p className="flex items-center gap-2 text-muted-foreground">
              <Spinner /> Ищу виды на чертеже…
            </p>
          )}
          {!pdf.geometryFromPdf && (
            <p className="flex items-start gap-2 rounded-lg bg-surface px-3 py-2.5 text-xs leading-relaxed ring-1 ring-foreground/5 ring-inset">
              <Info aria-hidden className="mt-px size-3.5 shrink-0 text-muted-foreground" />
              Сейчас контур взят из DXF. «Применить» заменит его контуром с чертежа.
            </p>
          )}

          <div className="space-y-4">
            <div className="space-y-1.5">
              <label className="text-xs font-medium text-muted-foreground" htmlFor="review-scale">
                Масштаб вида
              </label>
              <Select value={String(meta.scale)} onValueChange={(v) => cand >= 0 && choose(cand, Number(v))} disabled={cand < 0}>
                <SelectTrigger id="review-scale" className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent position="popper">
                  {scales.map((s) => (
                    <SelectItem key={s} value={String(s)}>
                      {scaleLabel(s)}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <p className="text-xs text-muted-foreground">{meta.scaleWhy}</p>
            </div>

            {meta.table && meta.table.rows.length > 0 && (
              <div className="space-y-1.5">
                <label className="text-xs font-medium text-muted-foreground" htmlFor="review-row">
                  Исполнение
                </label>
                <Select value={String(meta.row)} onValueChange={(v) => setMeta({ ...meta, row: Number(v) })}>
                  <SelectTrigger id="review-row" className="w-full">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent position="popper">
                    <SelectItem value="-1">как нарисовано</SelectItem>
                    {meta.table.rows.map((r, i) => (
                      <SelectItem key={i} value={String(i)}>
                        {r.designation} —{' '}
                        {Object.entries(r.values)
                          .map(([k, v]) => `${k === 'mass' ? 'масса' : k}=${n1(v)}`)
                          .join(', ')}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            )}
          </div>

          {g ? (
            <div className="space-y-2">
              <p className="label-caps">Деталь по выбранному виду</p>
              <dl className="divide-y divide-border/60 rounded-xl bg-surface px-3.5 py-1 tabular-nums ring-1 ring-foreground/5 ring-inset">
                <Fact label="Габарит">
                  {`${n0(g.width)} × ${n0(g.height)}${NBSP}мм`}
                </Fact>
                <Fact label="Площадь">{`${n2(g.netArea / 1e6)}${NBSP}м²`}</Fact>
                <Fact label="Длина реза">{meters(g.cutLength)}</Fact>
                <Fact label="Врезок">{g.pierces}</Fact>
                <Fact label="Линий гиба">{g.bends.length}</Fact>
                {check && (
                  <>
                    <Fact label="Масса по контуру">{kg(check.calc)}</Fact>
                    <Fact label="Масса по чертежу" className={MASS_TONE[check.status]}>
                      <span className="inline-flex items-center gap-1.5">
                        {check.status !== 'unknown' && <StatusIcon kind={MASS_ICON[check.status]} />}
                        {check.drawing ? kg(check.drawing) : '—'}
                        {check.ratio ? ` (${massPct(check.ratio)})` : ''}
                      </span>
                    </Fact>
                  </>
                )}
              </dl>
            </div>
          ) : (
            re !== undefined && (
              <div className="flex flex-col items-center gap-2 rounded-xl bg-surface px-4 py-6 text-center text-muted-foreground ring-1 ring-foreground/5 ring-inset">
                <MousePointerClick aria-hidden className="size-5 opacity-70" />
                Вид не выбран — щёлкните деталь на чертеже.
              </div>
            )
          )}
          {check?.densityNote && <p className="text-xs text-muted-foreground">{check.densityNote}</p>}
          {g && g.stretched.length > 0 && <p className="text-xs text-muted-foreground">По таблице/размерам: {g.stretched.join(', ')}</p>}
        </div>
        <div className="flex items-center justify-end gap-2 border-t border-border/70 px-5 py-3.5">
          <Button variant="outline" onClick={closeDialog}>
            Отмена
          </Button>
          <Button disabled={!g} onClick={apply} className="min-w-28">
            Применить
          </Button>
        </div>
      </aside>
    </>
  );
}

export function PdfReviewDialog(): ReactElement | null {
  const id = useStore((s) => (s.ui.dialog?.kind === 'pdfReview' ? s.ui.dialog.id : null));
  const base = useStore((s) => (id ? s.order.positions.find((p) => p.id === id) : undefined));
  const ai = useStore((s) => s.order.ai);
  const pos = useMemo(() => (base ? effectivePositions([base], ai)[0] : undefined), [base, ai]);
  if (!id || !base?.pdf || !pos) return null;
  return (
    <Dialog open onOpenChange={(o) => !o && closeDialog()}>
      <DialogContent
        showCloseButton={false}
        onOpenAutoFocus={(e) => {
          // фокус — на само окно, а не на «Закрыть»: иначе при открытии сразу всплывает его подсказка; Tab — дальше по окну
          e.preventDefault();
          if (e.currentTarget instanceof HTMLElement) e.currentTarget.focus();
        }}
        className={cn(
          'grid h-[92dvh] max-w-[min(1320px,96vw)] grid-cols-[1fr_360px] gap-0 overflow-hidden p-0 sm:max-w-[min(1320px,96vw)]',
          // телефон: чертёж сверху — по своей высоте, но не больше 55 % (без пустого «стола»), панель — остальное
          'max-md:grid-cols-1 max-md:grid-rows-[fit-content(55%)_minmax(0,1fr)]',
        )}
      >
        <Review key={id} base={base} pos={pos} />
      </DialogContent>
    </Dialog>
  );
}
