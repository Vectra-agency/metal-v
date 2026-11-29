// «Гибы» в карточке позиции: сколько в расчёте и откуда (линии DXF, чертёж PDF, исполнение того же чертежа, вручную,
// ИИ), эскиз с каждым гибом своим цветом и номером, почему каждая линия — гиб, какие линии гибом не засчитаны и почему,
// и разбор гибов ИИ (сколько гибов он видит и на чём это основано) — даже если с расчётом совпадает.
// Вид «3D» — та же развёртка, согнутая по линиям гиба (FoldPanel, грузится отдельно вместе с three.js).
// Гибы не из линий DXF (чертёж PDF, исполнение, ИИ) человек сверяет и подтверждает «Гибы проверены» — без этого
// КП не выпустить (задача #1).
import { lazy, Suspense, useMemo, useState, type ReactElement } from 'react';
import type { AiChange } from '@/ai/apply.ts';
import { bendCheck, bendSource } from '@/bends.ts';
import { AiText } from '@/components/ai/AiText.tsx';
import { CatDot } from '@/components/common/CostBar.tsx';
import { Check, Sparkles, TriangleAlert, X } from '@/components/common/icons.ts';
import { ErrorBoundary } from '@/components/common/ErrorBoundary.tsx';
import { bendColor, PartPreview } from '@/components/common/PartPreview.tsx';
import { Button } from '@/components/ui/button.tsx';
import { Skeleton } from '@/components/ui/skeleton.tsx';
import { dateDay, n0, NBSP, plural } from '@/format.ts';
import { cn } from '@/lib/utils.ts';
import type { OrderPosition } from '@/order.ts';
import { acknowledge } from '@/store/aiActions.ts';
import { useStore } from '@/store/store.ts';
import { Segmented } from './Segmented.tsx';
import { CHIP, Section } from './Section.tsx';

const FoldPanel = lazy(() => import('./FoldPanel.tsx'));

/** Вид эскиза гибов — последний выбранный (на время открытой страницы) */
type BendView = 'flat' | '3d';
let lastView: BendView = 'flat';

const bendsWord = (n: number) => `${n}${NBSP}${plural(n, 'гиб', 'гиба', 'гибов')}`;

/** Номер гиба — кружок цвета линии на эскизе */
export function BendNo({ i }: { i: number }): ReactElement {
  return (
    <span aria-hidden className="grid size-5 shrink-0 place-items-center rounded-full text-[11px] font-semibold text-white tabular-nums shadow-2xs" style={{ background: bendColor(i) }}>
      {i + 1}
    </span>
  );
}

export function BendsSection({ base, pos, changes }: { base: OrderPosition; pos: OrderPosition; changes: AiChange[] }): ReactElement | null {
  const all = useStore((s) => s.order.positions);
  const review = useStore((s) => s.order.ai?.analysis.bends?.find((b) => b.id === base.id));
  const src = useMemo(() => bendSource(base, all), [base, all]);
  const checks = useStore((s) => s.order.checks);
  const [view, setViewState] = useState<BendView>(lastView);
  const setView = (v: BendView) => {
    lastView = v;
    setViewState(v);
  };
  const count = pos.bends;
  if (!src && !review && count === 0) return null;

  const found = src && src.kind !== 'none' ? src.lines.length : 0;
  const byAi = changes.some((c) => c.field === 'bends');
  const manual = !byAi && base.bends !== found;
  const origin = byAi
    ? `по предложению ИИ (в файлах — ${found ? bendsWord(found) : 'линий гиба нет'})`
    : manual
      ? found
        ? `вручную: в файлах ${bendsWord(found)}`
        : 'вручную — в файлах линий гиба нет'
      : (src?.text ?? 'линий гиба не найдено');
  const sameWhy = !!src && src.lines.length > 1 && src.lines.every((l) => l.why === src.lines[0].why);
  const check = bendCheck(base, pos, all, byAi);
  const checkedAt = check ? checks?.[check.id] : undefined;

  return (
    <Section
      headingId="bends-h"
      title="Гибы"
      data-sheet-focus="bendlines"
      aside={
        <span className="inline-flex items-center gap-1.5 text-sm text-muted-foreground">
          <CatDot cat="bend" />в расчёте <b className="font-semibold text-foreground tabular-nums">{count}</b>
        </span>
      }
    >
      <p className="-mt-1 text-[13px] text-muted-foreground">Откуда: {origin}</p>
      {check &&
        (checkedAt ? (
          <p className="flex items-center gap-1.5 text-[13px] text-ok">
            <Check aria-hidden className="size-3.5 shrink-0" />
            Гибы проверены {dateDay(checkedAt)}
          </p>
        ) : (
          <div className="space-y-2.5 rounded-xl bg-warn-soft px-3.5 py-3 text-sm ring-1 ring-warn/30 ring-inset">
            <p className="font-medium">Гибы не проверены — без этого КП не выпустить</p>
            <p className="text-[13px] text-foreground/80">
              {bendsWord(check.count)} {check.text}. Сверьте линии на развёртке и 3D с чертежом; если число неверное — исправьте его выше, в «Гибы».
            </p>
            <Button size="sm" variant="outline" onClick={() => acknowledge(check.id)}>
              <Check aria-hidden />
              Гибы проверены
            </Button>
          </div>
        ))}
      {src?.kind === 'twin' && manual === false && src.lines.length > 0 && (
        <p className="text-xs text-muted-foreground">Ниже — вид исполнения {src.twin}: линии гиба взяты с него.</p>
      )}

      {src?.preview && (src.lines.length > 0 || src.rejected.length > 0) && (
        <figure className="space-y-2">
          {src.lines.length > 0 && (
            <Segmented<BendView>
              value={view}
              onChange={setView}
              label="Вид гибов"
              items={[
                { value: 'flat', label: 'Развёртка' },
                { value: '3d', label: '3D' },
              ]}
            />
          )}
          {view === '3d' && src.lines.length > 0 ? (
            <ErrorBoundary scope="panel" label="3D-вид гибов">
              <Suspense fallback={<Skeleton className="h-72 w-full rounded-xl sm:h-80" />}>
                <FoldPanel key={base.id} posId={base.id} src={src} thickness={pos.thickness} />
              </Suspense>
            </ErrorBoundary>
          ) : (
            <>
              <div className="rounded-xl bg-surface p-2 ring-1 ring-foreground/5 ring-inset">
                <PartPreview preview={src.preview} size="large" numbered notBends className="bg-transparent" />
              </div>
              <figcaption className="px-0.5 text-xs text-muted-foreground">
                {src.kind === 'dxf' ? 'Контур из DXF' : 'Вид на чертеже PDF'}: гибы — цветом с номером, серым с «×» — линии, которые гибом не засчитаны.
              </figcaption>
            </>
          )}
        </figure>
      )}

      {src && sameWhy ? (
        <div className="space-y-2 text-sm">
          <ol className="flex flex-wrap gap-1.5" aria-label="Линии гиба">
            {src.lines.map((l, i) => (
              <li key={i} className="inline-flex h-7 items-center gap-1.5 rounded-full bg-surface pr-2.5 pl-1 tabular-nums ring-1 ring-foreground/5 ring-inset">
                <BendNo i={i} />
                <span className="sr-only">Гиб {i + 1}: </span>
                {l.len > 0 ? `${n0(l.len)}${NBSP}мм` : '—'}
              </li>
            ))}
          </ol>
          <p className="flex items-start gap-2 text-[13px] text-muted-foreground">
            <Check aria-hidden className="mt-0.5 size-3.5 shrink-0 text-bend" />
            <span>
              Все {src.lines.length}: {src.lines[0].why}
            </span>
          </p>
        </div>
      ) : (
        src &&
        src.lines.length > 0 && (
          <ol className="space-y-2 text-sm" aria-label="Линии гиба">
            {src.lines.map((l, i) => (
              <li key={i} className="flex items-start gap-2.5">
                <BendNo i={i} />
                <span className="pt-px">
                  {l.len > 0 && (
                    <span className="font-medium tabular-nums">
                      {n0(l.len)}
                      {NBSP}мм —{' '}
                    </span>
                  )}
                  <span className="text-muted-foreground">{l.why}</span>
                </span>
              </li>
            ))}
          </ol>
        )
      )}

      {src && src.rejected.length > 0 && (
        <div className="space-y-2">
          <p className="label-caps">Не засчитаны гибом</p>
          <ul className="space-y-2 text-sm" aria-label="Линии, не засчитанные гибом">
            {src.rejected.map((l, i) => (
              <li key={i} className="flex items-start gap-2.5 text-muted-foreground">
                <span aria-hidden className="grid size-5 shrink-0 place-items-center rounded-full bg-muted text-muted-foreground ring-1 ring-foreground/8 ring-inset">
                  <X className="size-3" />
                </span>
                <span className="pt-px">
                  {l.len > 0 && (
                    <span className="tabular-nums">
                      {n0(l.len)}
                      {NBSP}мм —{' '}
                    </span>
                  )}
                  {l.why}
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}

      {review && (
        <div className="space-y-1.5 rounded-xl bg-ai-soft/70 px-3.5 py-3 text-sm ring-1 ring-ai/15 ring-inset">
          <div className="flex flex-wrap items-center gap-2">
            <Sparkles aria-hidden className="size-4 text-ai" />
            <span className="font-medium">ИИ: {review.count == null ? 'число гибов по чертежу не определить' : bendsWord(review.count)}</span>
            {review.count != null &&
              (review.count === count ? (
                <span className={cn(CHIP, 'bg-ok-soft text-ok ring-1 ring-ok/25 ring-inset')}>
                  <Check aria-hidden />
                  совпадает с расчётом
                </span>
              ) : (
                <span className={cn(CHIP, 'bg-warn-soft text-warn ring-1 ring-warn/30 ring-inset')}>
                  <TriangleAlert aria-hidden />в расчёте {count}
                </span>
              ))}
          </div>
          <AiText as="p" text={review.reasoning} positionId={base.id} evidence className="leading-relaxed text-foreground/90" />
        </div>
      )}
    </Section>
  );
}
