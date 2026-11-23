// Сводка цены вверху карточки: себестоимость 1 шт → цена клиенту за 1 шт × кол-во = сумма клиенту и полоса долей
// (металл, резка, гибка, доп. работы). Числа меняются плавно при правке этой позиции; при переходе к другой
// позиции сводка пересоздаётся (key) — без «прокрутки» чисел от соседней.
import NumberFlow, { NumberFlowGroup } from '@number-flow/react';
import type { ReactElement, ReactNode } from 'react';
import { CATS, CostBar, type CatKey } from '@/components/common/CostBar.tsx';
import { Money } from '@/components/common/Money.tsx';
import type { PosResult } from '@/core/pricing.ts';
import { n1, NBSP } from '@/format.ts';
import { cn } from '@/lib/utils.ts';
import type { QuoteLine } from '@/quote.ts';

/** Как в Money: копейки — в режиме «до копеек» или у мелких сумм (до 100 ₽) с копейками */
function Num({ value, kop, className }: { value: number | null | undefined; kop?: boolean; className?: string }): ReactElement {
  if (value == null || !Number.isFinite(value)) return <Money value={value} className={className} />;
  const cents = kop || (Math.abs(value) < 100 && Math.abs(value - Math.round(value)) >= 0.005);
  return (
    <NumberFlow
      value={value}
      locales="ru-RU"
      format={cents ? { minimumFractionDigits: 2, maximumFractionDigits: 2 } : { maximumFractionDigits: 0 }}
      suffix={`${NBSP}₽`}
      className={cn('whitespace-nowrap', className)}
    />
  );
}

function Cell({ label, children, sub, end }: { label: string; children: ReactNode; sub?: ReactNode; end?: boolean }): ReactElement {
  return (
    <div className={cn('min-w-0', end && '@lg:ml-auto @lg:text-right')}>
      <dt className="label-caps truncate">{label}</dt>
      <dd className={cn('mt-1 flex items-baseline gap-1.5', end && '@lg:justify-end')}>
        {children}
        {sub}
      </dd>
    </div>
  );
}

/** Знак между показателями (→ × =) — только в одну строку, на узкой карточке показатели идут сеткой 2×2 */
function Op({ children }: { children: string }): ReactElement {
  return (
    <span aria-hidden className="hidden pb-[3px] text-base leading-7 text-muted-foreground/70 @lg:block">
      {children}
    </span>
  );
}

export interface PriceSummaryProps {
  r: PosResult;
  line: QuoteLine | undefined;
  qty: number;
  kop: boolean; // КП «до копеек»
  markupPct: number;
}

export function PriceSummary({ r, line, qty, kop, markupPct }: PriceSummaryProps): ReactElement {
  const parts: Partial<Record<CatKey, number>> = { material: r.piece.material, cut: r.piece.cut + r.piece.pierce, bend: r.piece.bend, extras: r.piece.extras };
  const total = Object.values(parts).reduce((a, v) => a + Math.max(0, v ?? 0), 0);
  const shares = CATS.filter((c) => (parts[c.key] ?? 0) > 0);
  return (
    <div className="@container rounded-xl bg-surface px-4 pt-3.5 pb-3 ring-1 ring-foreground/5 ring-inset">
      <NumberFlowGroup>
        <dl className="grid grid-cols-2 gap-x-4 gap-y-3 @lg:flex @lg:items-end @lg:gap-x-3.5">
          <Cell label="Себест. за 1 шт">
            <Num value={r.piece.total} className="numeric-display text-lg leading-7 font-medium text-muted-foreground" />
          </Cell>
          <Op>→</Op>
          <Cell label="Клиенту за 1 шт" sub={<span className="text-xs whitespace-nowrap text-muted-foreground">+{n1(markupPct)}{NBSP}%</span>}>
            <Num value={line?.price} kop={kop} className="numeric-display text-lg leading-7 font-semibold" />
          </Cell>
          <Op>×</Op>
          <Cell label="Кол-во">
            <NumberFlow value={qty} locales="ru-RU" suffix={`${NBSP}шт`} className="numeric-display text-lg leading-7 font-medium whitespace-nowrap" />
          </Cell>
          <Op>=</Op>
          <Cell label="Сумма клиенту" end>
            <Num value={line?.sum} kop={kop} className="numeric-display text-2xl leading-7 font-semibold tracking-tight" />
          </Cell>
        </dl>
      </NumberFlowGroup>
      {total > 0 && (
        <div className="mt-3 space-y-1.5">
          <CostBar parts={parts} className="h-1.5" />
          {/* подписи к полосе: для диктора доли уже есть в подписи самой полосы */}
          <ul aria-hidden className="flex flex-wrap gap-x-3 gap-y-0.5 text-xs text-muted-foreground">
            {shares.map((c) => (
              <li key={c.key} className="inline-flex items-center gap-1.5 tabular-nums">
                <span aria-hidden className={cn('size-1.5 rounded-full', c.dot)} />
                {c.label} {Math.round(((parts[c.key] ?? 0) / total) * 100)}
                {NBSP}%
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
