// Группа «материал + толщина» (перенесено из SheetsSection): лист, своя цена ₽/кг, списание; факты о цене и листе,
// пояснения про потолок отхода и разбиение, листы раскроя и список «Позиции группы» (подсветка — общая с листами).
import { useMemo, useState, type ReactElement, type ReactNode } from 'react';
import { cn } from '@/lib/utils.ts';
import { Alert, AlertDescription } from '@/components/ui/alert.tsx';
import { Button } from '@/components/ui/button.tsx';
import { Field, FieldLabel } from '@/components/ui/field.tsx';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select.tsx';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip.tsx';
import { CatDot } from '@/components/common/CostBar.tsx';
import { ErrorBoundary } from '@/components/common/ErrorBoundary.tsx';
import { Info, TriangleAlert } from '@/components/common/icons.ts';
import { NumInput } from '@/components/common/NumInput.tsx';
import { OfferSource } from '@/components/prices/SourceBadge.tsx';
import type { SheetPolicy } from '@/core/materials.ts';
import { fmtSheet, type GroupResult, type OrderResult, type SheetOption } from '@/core/pricing.ts';
import { kg, n0, n1, n2, pct, rub, rub0, thick } from '@/format.ts';
import { mcUrl } from '@/mcUrl.ts';
import type { OrderPosition } from '@/order.ts';
import { openPosition, setHighlight, setPolicy, setPriceOverride, setSheetChoice } from '@/store/actions.ts';
import { useStore } from '@/store/store.ts';
import { SheetSvg } from './SheetSvg.tsx';

export const AUTO = '__auto';
const SHOWN_SHEETS = 4;

export const POLICY_LABEL: Record<SheetPolicy, string> = {
  length: 'по раскрою (остаток — деловой)',
  whole: 'целыми листами',
  bbox: 'по габариту деталей + отход',
};

/** «Рулон 1500 × 2,35 м» / «Лист 1500×3000 × 2» — что взять для группы */
export function sheetTake(c: SheetOption): string {
  if (c.offer.coil) return `рулон ${c.offer.w} × ${n2(c.coilM ?? 0)} м`;
  const n = c.nest.sheets.length;
  return `лист ${fmtSheet(c.offer.w, c.offer.l)} × ${n} шт`;
}

/** Карточка группы в поле зрения (из «Списка листов»): прокрутка, фокус и короткая подсветка рамкой */
export function revealGroupCard(key: string): void {
  const el = document.querySelector<HTMLElement>(`article[data-group="${CSS.escape(key)}"]`);
  if (!el) return;
  const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  el.scrollIntoView({ block: 'start', behavior: still ? 'auto' : 'smooth' });
  if (!el.hasAttribute('tabindex')) el.setAttribute('tabindex', '-1');
  el.focus({ preventScroll: true });
  if (!still) {
    el.animate([{ outline: '2px solid var(--ring)', outlineOffset: '3px' }, { outline: '2px solid transparent', outlineOffset: '3px' }], {
      duration: 1400,
      easing: 'cubic-bezier(0.22, 1, 0.36, 1)',
    });
  }
}

/** Показатель в шапке: «детали 17,5 кг» — подпись приглушена, значение — основным цветом */
function Stat({ label, children }: { label?: string; children: ReactNode }): ReactElement {
  return (
    <li className="inline-flex h-6 items-center gap-1 rounded-md bg-surface px-2 text-xs whitespace-nowrap text-muted-foreground tabular-nums">
      {label && <span>{label}</span>}
      <span className="font-medium text-foreground">{children}</span>
    </li>
  );
}

function Fact({ label, children }: { label: string; children: ReactNode }): ReactElement {
  return (
    <div className="flex min-w-0 flex-col gap-0.5">
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className="text-[13px] tabular-nums">{children}</dd>
    </div>
  );
}

/** Заполнение листа: число и тонкая полоса (металл — синим) */
function Fill({ v }: { v: number }): ReactElement {
  return (
    <span className="flex items-center gap-2">
      <span className="font-semibold">{pct(v)}</span>
      <span aria-hidden className="h-1.5 w-full max-w-20 overflow-hidden rounded-full bg-foreground/10">
        <span className="block h-full rounded-full bg-metal" style={{ width: `${Math.min(100, Math.max(0, v * 100))}%` }} />
      </span>
    </span>
  );
}

/** Потолок отхода: по раскрою вышло бы больше — в расчёте ограничено (меняется в «Расценках») */
function CapNote({ g }: { g: GroupResult }): ReactElement | null {
  const maxWaste = useStore((s) => s.settings.maxWastePct);
  const maxWhole = useStore((s) => s.settings.maxWasteWholePct);
  const c = g.chosen;
  if (!c.capped) return null;
  return (
    <p className="flex items-start gap-2 border-t border-foreground/8 pt-2.5 text-xs text-muted-foreground">
      <Info aria-hidden className="mt-px size-3.5 shrink-0" />
      <span>
        {c.offer.coil ? (
          <>
            По длине размотки рулона ({n2(c.coilM ?? 0)} м) вышло бы {rub0(c.nest.sheetsFractional * c.sheetPrice)}, но отход ограничен{' '}
            {g.policy === 'whole' ? (maxWhole ?? 100) : maxWaste}% к массе заготовок. Потолок меняется в «Расценках».
          </>
        ) : g.policy === 'whole' ? (
          <>
            Целыми листами вышло бы {rub0(Math.ceil(c.nest.sheetsFractional - 1e-9) * c.sheetPrice)} — для такой партии это неправдоподобно, поэтому отход ограничен{' '}
            {maxWhole ?? 100}% к массе заготовок. Потолок меняется в «Расценках».
          </>
        ) : (
          <>
            По раскрою этого заказа вышло бы {rub0(c.nest.sheetsFractional * c.sheetPrice)}, но отход ограничен {maxWaste}% к массе заготовок: неудобные детали
            цех обычно докладывает к другим заказам. Потолок меняется в «Расценках».
          </>
        )}
      </span>
    </p>
  );
}

/** Цена, лист (метр рулона), сколько в расчёте и заполнение — плашкой; источник цены — строкой ниже */
function OfferFacts({ g }: { g: GroupResult }): ReactElement {
  const c = g.chosen;
  const o = c.offer;
  return (
    <div className="flex flex-col gap-2.5 rounded-lg bg-surface px-3.5 py-3">
      <dl className="grid grid-cols-2 gap-x-6 gap-y-3 sm:grid-cols-4">
        <Fact label="Цена">
          <span className="font-semibold">{n2(o.pricePerKg)} ₽/кг</span>
        </Fact>
        {o.coil ? (
          <>
            <Fact label={`1 м рулона ${o.w} мм`}>
              {n1(c.sheetKg)} кг · {rub0(c.sheetPrice)}
            </Fact>
            <Fact label="Размотка">
              <span className="font-semibold">{n2(c.coilM ?? 0)} м</span>
              {c.capped && <span className="text-muted-foreground"> · в расчёте {n2(c.sheetsCharged)} м</span>}
            </Fact>
          </>
        ) : (
          <>
            <Fact label={`Лист ${fmtSheet(o.w, o.l)}`}>
              {n1(c.sheetKg)} кг · {rub0(c.sheetPrice)}
            </Fact>
            <Fact label="В расчёте">
              <span className="font-semibold">{n2(c.sheetsCharged)}</span> листа
            </Fact>
          </>
        )}
        <Fact label="Заполнение">
          <Fill v={c.nest.utilization} />
        </Fact>
      </dl>
      <div className="text-xs text-muted-foreground">
        <OfferSource offer={o} href={mcUrl(g.material.mc.category, g.t)} />
      </div>
      <CapNote g={g} />
    </div>
  );
}

function SplitNote({ g, names }: { g: GroupResult; names: Map<string, string> }): ReactElement | null {
  const c = g.chosen;
  const splits = Object.entries(c.splits);
  if (!splits.length) return null;
  return (
    <Alert className="border-warn/40 bg-warn-soft py-2">
      <TriangleAlert className="text-warn" />
      <AlertDescription className="text-xs text-foreground/80">
        {c.offer.coil ? `Шире рулона ${c.offer.w} мм` : 'Не помещаются на лист целиком'} и считаются из частей: {splits.map(([id, sp]) => `${names.get(id) ?? id} — ${sp.pieces} ч.`).join('; ')}
      </AlertDescription>
    </Alert>
  );
}

function GroupPositions({ g, res, byId, highlight }: { g: GroupResult; res: OrderResult; byId: Map<string, OrderPosition>; highlight: string | null }): ReactElement {
  return (
    <div className="min-w-0">
      <div className="mb-1 flex items-baseline justify-between gap-2 px-2">
        <span className="label-caps">Позиции группы</span>
        <span className="label-caps">Металл/шт</span>
      </div>
      <ul className="flex flex-col gap-px" aria-label="Позиции группы">
        {g.positionIds.map((id) => {
          const p = byId.get(id);
          const r = res.positions.get(id);
          if (!p || !r) return null;
          const on = highlight === id;
          return (
            <li key={id}>
              <button
                type="button"
                data-row={id}
                onMouseEnter={() => setHighlight(id)}
                onMouseLeave={() => setHighlight(null)}
                onFocus={() => setHighlight(id)}
                onBlur={() => setHighlight(null)}
                onClick={() => openPosition(id)}
                className={cn(
                  'grid w-full grid-cols-[auto_minmax(0,1fr)_auto] items-start gap-x-2.5 rounded-lg px-2 py-1.5 text-left transition-colors focus-ring hover:bg-foreground/[0.045]',
                  on && 'bg-foreground/[0.045]',
                )}
              >
                {/* образец цвета детали на листе: подсвеченная — оранжевым, как на рисунке */}
                <span
                  aria-hidden
                  className={cn('mt-[3px] size-2.5 rounded-[3px] border transition-colors', on ? 'border-cut bg-cut/25' : 'border-metal/90 bg-metal/15')}
                />
                <span className="min-w-0">
                  <span className="block truncate text-[13px] font-medium" title={p.name}>
                    {p.name}
                  </span>
                  <span className="block text-xs text-muted-foreground tabular-nums">
                    {n0(p.geom.width)}×{n0(p.geom.height)} мм · {n0(r.qty)} шт · доля {pct(r.share)}
                  </span>
                </span>
                <span className="text-right text-[13px] font-medium tabular-nums">{rub(r.piece.material)}</span>
              </button>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

export function GroupCard({ g, res, byId }: { g: GroupResult; res: OrderResult; byId: Map<string, OrderPosition> }): ReactElement {
  const choice = useStore((s) => s.order.sheetChoice[g.key]);
  const override = useStore((s) => s.order.priceOverride[g.key] ?? 0);
  const highlight = useStore((s) => s.ui.highlight);
  const [showAll, setShowAll] = useState(false);
  const c = g.chosen;
  const sheets = c.nest.sheets;
  const visible = showAll ? sheets : sheets.slice(0, SHOWN_SHEETS);
  const names = useMemo(() => new Map(g.positionIds.map((id) => [id, byId.get(id)?.name ?? id])), [g.positionIds, byId]);
  const label = `${g.material.label} · ${thick(g.t)}`;
  const hl = highlight && g.positionIds.includes(highlight) ? highlight : null;
  const auto = fmtSheet(g.auto.offer.w, g.auto.offer.l);

  return (
    <article
      aria-label={label}
      data-group={g.key}
      // прокрутка к карточке (из «Списка листов» и замечаний) — с запасом под липкие шапку, итоги и вкладки
      className="surface-card flex min-w-0 scroll-mt-[calc(var(--header-h)+var(--strip-h)+3.75rem)] flex-col gap-4 p-4 outline-none focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-ring/60 sm:p-5"
    >
      <header className="flex flex-wrap items-start justify-between gap-x-4 gap-y-2">
        <div className="min-w-0">
          <h3 className="text-base font-semibold tracking-tight">
            {g.material.label} <span className="font-normal whitespace-nowrap text-muted-foreground">· {thick(g.t)}</span>
          </h3>
          <ul className="mt-2 flex flex-wrap gap-1.5" aria-label="Показатели группы">
            <Stat>{g.positionIds.length} поз.</Stat>
            <Stat label="детали">{kg(g.partsKg)}</Stat>
            <Stat label="по габариту">{kg(g.bboxKg)}</Stat>
          </ul>
        </div>
        {/* узкий экран: сумма переносится под название — тогда выравнивание по левому краю */}
        <div className="shrink-0 sm:text-right" title="Металл группы">
          <div className="label-caps flex items-center gap-1.5 sm:justify-end">
            <CatDot cat="material" />
            Металл группы
          </div>
          <div className="mt-0.5 numeric-display text-2xl leading-tight font-semibold">{rub0(g.materialCost)}</div>
        </div>
      </header>

      {/* планшет: лист и цена в ряд, списание — ниже на всю ширину; от 1024 px — все три в ряд */}
      <div className="grid items-start gap-3 sm:grid-cols-2 lg:grid-cols-[minmax(0,1.35fr)_minmax(0,0.8fr)_minmax(0,1.3fr)]">
        <Field className="gap-1.5">
          <FieldLabel className="text-xs font-medium text-muted-foreground">Лист</FieldLabel>
          <Select value={choice ?? AUTO} onValueChange={(v) => setSheetChoice(g.key, v === AUTO ? null : v)}>
            <SelectTrigger className="w-full" aria-label={`Лист для «${label}»`}>
              <SelectValue />
            </SelectTrigger>
            <SelectContent position="popper">
              <SelectItem value={AUTO}>Авто: {auto}</SelectItem>
              {g.options.map((o) => {
                const k = fmtSheet(o.offer.w, o.offer.l);
                return (
                  <SelectItem key={k} value={k} className="tabular-nums">
                    {k} — {rub0(o.materialCost)}
                    {o.offer.rule ? ' (по правилу)' : ''}
                    {Object.keys(o.splits).length ? ' (с разбиением)' : ''}
                  </SelectItem>
                );
              })}
            </SelectContent>
          </Select>
          {g.autoChosen ? (
            <p className="text-xs leading-snug text-muted-foreground">Авто {g.autoWhy}</p>
          ) : (
            <p className="text-xs leading-snug text-muted-foreground">
              Выбран вручную; авто — {auto}.{' '}
              <button
                type="button"
                className="rounded-sm font-medium text-foreground underline-offset-2 hover:underline focus-ring"
                onClick={() => setSheetChoice(g.key, null)}
              >
                Вернуть авто
              </button>
            </p>
          )}
        </Field>
        <Field className="gap-1.5">
          <FieldLabel className="text-xs font-medium text-muted-foreground">Своя цена</FieldLabel>
          <NumInput
            aria-label={`Своя цена металла для «${label}», ₽/кг`}
            title="Своя цена металла, ₽/кг (пусто — mc.ru)"
            value={override}
            allowEmpty
            placeholder={n2(c.offer.pricePerKg)}
            suffix="₽/кг"
            onChange={(v) => setPriceOverride(g.key, v > 0 ? v : null)}
          />
        </Field>
        <Field className="gap-1.5 sm:col-span-2 lg:col-span-1">
          <FieldLabel className="text-xs font-medium text-muted-foreground">Списание</FieldLabel>
          <Tooltip>
            <Select value={g.policy} onValueChange={(v) => setPolicy(g.material.id, v as SheetPolicy)}>
              <TooltipTrigger asChild>
                <SelectTrigger className="w-full" aria-label={`Списание металла: ${g.material.label}`}>
                  <SelectValue />
                </SelectTrigger>
              </TooltipTrigger>
              <SelectContent position="popper">
                {(Object.keys(POLICY_LABEL) as SheetPolicy[]).map((k) => (
                  <SelectItem key={k} value={k}>
                    {POLICY_LABEL[k]}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <TooltipContent>Как цех считает металл — для всех позиций этого материала</TooltipContent>
          </Tooltip>
        </Field>
      </div>

      <OfferFacts g={g} />
      <SplitNote g={g} names={names} />

      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_19rem]">
        <ErrorBoundary scope="panel" label="Раскрой группы">
          <div className="flex min-w-0 flex-col gap-2 rounded-lg bg-surface p-3">
            {/* рулон — одна полоса (длинная — в несколько рядов) на всю ширину; один-два листа — крупнее */}
            <div
              className={cn(
                c.offer.coil ? 'flex flex-col gap-3' : 'grid gap-3',
                !c.offer.coil && (sheets.length > 2 ? 'grid-cols-[repeat(auto-fill,minmax(200px,1fr))]' : 'grid-cols-[repeat(auto-fill,minmax(min(100%,300px),1fr))]'),
              )}
            >
              {visible.map((s, i) => (
                <SheetSvg
                  key={i}
                  sheet={s}
                  index={i}
                  w={c.offer.coil ? Math.max(s.usedLength, 1) : c.nest.sheetW}
                  h={c.nest.sheetH}
                  showUsed={!c.offer.coil && i === sheets.length - 1 && g.policy === 'length' && !c.capped}
                  names={names}
                  highlight={hl}
                  truncated={c.nest.truncated}
                  coilWidth={c.offer.coil ? c.offer.w : undefined}
                />
              ))}
            </div>
            {sheets.length > SHOWN_SHEETS && (
              <Button variant="ghost" size="sm" className="-ml-1.5 w-fit" onClick={() => setShowAll((v) => !v)} aria-expanded={showAll}>
                {showAll ? 'Свернуть' : `Показать все листы (${sheets.length})`}
              </Button>
            )}
            {c.nest.truncated && <p className="text-xs text-muted-foreground">* Деталей очень много — раскладка посчитана по пропорциональной выборке.</p>}
          </div>
        </ErrorBoundary>
        <GroupPositions g={g} res={res} byId={byId} highlight={hl} />
      </div>
    </article>
  );
}
