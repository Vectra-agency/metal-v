// Низ «Итога заказа»: из чего складывается себестоимость (полоса долей + легенда с суммами и %) и объёмы заказа
// чипами: позиции, штуки, металл в деталях, рез, гибы, раскрой.
import type { ReactElement, ReactNode } from 'react';
import { CATS, CatDot, type CatKey } from '@/components/common/CostBar.tsx';
import { cn } from '@/lib/utils.ts';
import { NBSP, rub0 } from '@/format.ts';

/** Полоса долей: сегменты-«пилюли» с зазором; цвет — категория стоимости */
function SplitBar({ parts, total, className }: { parts: Record<CatKey, number>; total: number; className?: string }): ReactElement {
  const items = CATS.map((c) => ({ ...c, v: Math.max(0, parts[c.key]) })).filter((c) => c.v > 0);
  const label = total > 0 ? items.map((c) => `${c.label} ${Math.round((c.v / total) * 100)}${NBSP}%`).join(', ') : 'нет данных о стоимости';
  return (
    <div role="img" aria-label={`Доли себестоимости: ${label}`} className={cn('flex h-2.5 min-w-24 gap-0.75', className)}>
      {total > 0 ? (
        items.map((c) => (
          <span
            key={c.key}
            className={cn('block h-full min-w-1.5 rounded-full transition-[flex-grow] duration-300 ease-out-soft', c.dot)}
            style={{ flexGrow: c.v / total, flexBasis: 0 }}
          />
        ))
      ) : (
        <span className="block h-full flex-1 rounded-full bg-muted" />
      )}
    </div>
  );
}

export interface CostSplitProps {
  parts: Record<CatKey, number>;
  total: number; // себестоимость: база для долей
  loading: boolean; // цены ещё не загружены — суммы «…»
  stats: { key: string; node: ReactNode; title?: string }[];
  className?: string;
}

export function CostSplit({ parts, total, loading, stats, className }: CostSplitProps): ReactElement {
  // металл и резка — всегда (даже по нулям), остальное — если есть
  const legend = CATS.filter((c) => parts[c.key] > 0 || c.key === 'material' || c.key === 'cut');
  const share = (v: number) => `${total > 0 ? Math.round((v / total) * 100) : 0}${NBSP}%`;
  return (
    // justify-between: в одну строку — объёмы у правого края, перенеслись — с начала строки
    <div className={cn('flex flex-wrap items-center justify-between gap-x-6 gap-y-3', className)}>
      <div className="flex min-w-0 flex-wrap items-center gap-x-5 gap-y-2.5 max-md:w-full">
        <SplitBar parts={parts} total={total} className="w-full md:w-52 xl:w-44 2xl:w-56" />
        <ul className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs" aria-label="Из чего складывается себестоимость">
          {legend.map((c) => (
            <li key={c.key} className="flex items-center gap-1.5 whitespace-nowrap">
              <CatDot cat={c.key} />
              <span className="text-muted-foreground">{c.label}</span>
              <span className="font-medium tabular-nums">{loading ? '…' : rub0(parts[c.key])}</span>
              <span className="text-muted-foreground tabular-nums">{share(parts[c.key])}</span>
            </li>
          ))}
        </ul>
      </div>
      <ul className="flex flex-wrap items-center gap-1.5" aria-label="Объёмы заказа">
        {stats.map((s) => (
          <li
            key={s.key}
            title={s.title}
            // inline-block, не flex: текст и <b> идут одной строкой, без лишних промежутков между кусками
            className="inline-block h-6 rounded-md bg-surface px-2 text-xs leading-6 whitespace-nowrap text-muted-foreground tabular-nums ring-1 ring-foreground/5 ring-inset [&_b]:font-medium [&_b]:text-foreground"
          >
            {s.node}
          </li>
        ))}
      </ul>
    </div>
  );
}
