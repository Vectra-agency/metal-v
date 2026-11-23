// Экран обработки первого запуска (ui-spec §2.5): чтение файлов и цены mc.ru с подробностями и временем, позиции,
// предварительная цена. Сразу после цен открывается расчёт, анализ ИИ идёт в фоне (его ход и заявка — в карточке ИИ);
// «Показать расчёт сейчас» — не дожидаясь обновления цен.
import type { ReactElement } from 'react';
import { ArrowRight } from 'lucide-react';
import { Button } from '@/components/ui/button.tsx';
import { Skeleton } from '@/components/ui/skeleton.tsx';
import { getMaterial } from '@/core/materials.ts';
import { n0, n1, NBSP, plural } from '@/format.ts';
import type { OrderPosition } from '@/order.ts';
import type { StageStatus } from '@/pipeline.ts';
import { useDerived } from '@/store/derived.tsx';
import { showResultNow } from '@/store/pipelineActions.ts';
import { useStore } from '@/store/store.ts';
import { StageList } from './StageList.tsx';

const SHOWN = 6;
const final = (s: StageStatus) => s === 'done' || s === 'skipped' || s === 'error';

// бегущая полоса по верхнему краю карточки: идёт работа (без выдуманного процента)
const ACTIVITY = 'linear-gradient(90deg, transparent 0%, color-mix(in oklch, var(--foreground) 60%, transparent) 50%, transparent 100%)';

function Guess({ on }: { on: boolean }): ReactElement | null {
  if (!on) return null;
  return (
    <span className="font-medium text-guessed" title="не найдено в файле">
      ?<span className="sr-only"> (не найдено в файле)</span>
    </span>
  );
}

function PositionLine({ p }: { p: OrderPosition }): ReactElement {
  const m = getMaterial(p.materialId);
  return (
    <li className="flex flex-col py-1 sm:flex-row sm:items-baseline sm:justify-between sm:gap-4">
      <span className="min-w-0 truncate font-medium text-foreground">{p.name}</span>
      <span className="shrink-0 whitespace-nowrap text-muted-foreground tabular-nums max-sm:text-xs">
        {m.short}
        <Guess on={p.guessed.material} /> · {n1(p.thickness)}
        {NBSP}мм
        <Guess on={p.guessed.thickness} /> · {p.qty}
        {NBSP}шт
        <Guess on={p.guessed.qty} />
      </span>
    </li>
  );
}

/** «Предварительно, до проверки ИИ: ≈ 189 700 ₽ клиенту · 7 поз. · 25 шт» и первые позиции */
function Preliminary(): ReactElement | null {
  const filesDone = useStore((s) => final(s.pipeline.stages.files.status));
  const pricesDone = useStore((s) => final(s.pipeline.stages.prices.status));
  const d = useDerived();
  if (!filesDone || !d.positions.length) return null;
  const active = d.positions.filter((p) => !p.disabled);
  const rest = d.positions.length - SHOWN;
  const total = Math.round(d.quote.total / 100) * 100;
  return (
    <div className="animate-fade-up border-t px-5 py-5 sm:px-6">
      <p className="label-caps">Предварительно, до проверки ИИ</p>
      {pricesDone ? (
        <p className="mt-1.5 flex flex-wrap items-baseline gap-x-2.5 gap-y-1">
          <span className="text-2xl font-semibold whitespace-nowrap numeric-display">
            ≈{NBSP}
            {n0(total)}
            {NBSP}₽
          </span>
          <span className="text-[0.8125rem] text-muted-foreground">
            клиенту · {active.length}
            {NBSP}поз. · {n0(d.res.totals.pieces)}
            {NBSP}шт
          </span>
        </p>
      ) : (
        <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1">
          <Skeleton className="h-7 w-36 rounded-md" />
          <span className="text-[0.8125rem] text-muted-foreground">Предварительная цена появится после обновления цен</span>
        </div>
      )}
      <ul className="mt-4 flex flex-col rounded-lg bg-surface px-3 py-1.5 text-[0.8125rem]" aria-label="Позиции заказа">
        {d.positions.slice(0, SHOWN).map((p) => (
          <PositionLine key={p.id} p={p} />
        ))}
        {rest > 0 && (
          <li className="py-1 text-muted-foreground">
            … ещё {rest} {plural(rest, 'позиция', 'позиции', 'позиций')}
          </li>
        )}
      </ul>
    </div>
  );
}

/** Цены ещё обновляются — можно не ждать */
function Actions(): ReactElement | null {
  const filesDone = useStore((s) => final(s.pipeline.stages.files.status));
  const pricesRunning = useStore((s) => s.pipeline.stages.prices.status === 'running');
  if (!filesDone || !pricesRunning) return null;
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-2 border-t bg-surface/60 px-5 py-3.5 sm:px-6">
      <Button onClick={showResultNow}>
        Показать расчёт сейчас
        <ArrowRight data-icon="inline-end" />
      </Button>
      <span className="text-xs text-muted-foreground">цены mc.ru обновятся в фоне</span>
    </div>
  );
}

export function ProcessingScreen(): ReactElement {
  const title = useStore((s) => s.order.title.trim());
  const ai = useStore((s) => !!s.ai.server?.configured);
  return (
    <section aria-labelledby="processing-title" className="mx-auto mt-2 w-full max-w-2xl animate-fade-up sm:mt-6 lg:mt-12">
      <div className="overflow-hidden surface-card">
        <div aria-hidden className="h-0.5 animate-shimmer" style={{ backgroundImage: ACTIVITY }} />
        <div className="px-5 pt-5 sm:px-6 sm:pt-6">
          <h1 id="processing-title" className="text-lg font-semibold tracking-[-0.015em] text-balance">
            {title ? `Расчёт заказа «${title}»` : 'Расчёт заказа'}
          </h1>
          <p className="mt-1 text-[0.8125rem] text-pretty text-muted-foreground">
            {ai
              ? 'Читаю чертежи и проверяю цены mc.ru. Анализ ИИ пойдёт в фоне — расчёт откроется сразу после цен.'
              : 'Читаю чертежи и проверяю цены mc.ru — расчёт откроется сам.'}
          </p>
        </div>
        <StageList className="px-5 py-5 sm:px-6" />
        <Preliminary />
        <Actions />
      </div>
    </section>
  );
}
