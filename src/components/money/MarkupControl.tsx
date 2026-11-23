// Наценка: пресеты 30/50/70/100 % сегментами и своя (поле %). Своё значение — ни один сегмент не выбран.
import type { ReactElement } from 'react';
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group.tsx';
import { NumInput } from '@/components/common/NumInput.tsx';
import { cn } from '@/lib/utils.ts';
import { NBSP, pct1 } from '@/format.ts';
import { setMarkup } from '@/store/actions.ts';
import { useStore } from '@/store/store.ts';

export const MARKUP_PRESETS: readonly number[] = [30, 50, 70, 100];

/** Сегмент на «дорожке»: выбранный — белая плашка с тенью, остальные — приглушённый текст */
const SEGMENT = cn(
  'h-7 min-w-11 rounded-md px-2 text-[13px] font-medium tabular-nums text-muted-foreground pointer-coarse:h-8',
  'hover:bg-foreground/[0.05] hover:text-foreground',
  'data-[state=on]:bg-card data-[state=on]:font-semibold data-[state=on]:text-foreground data-[state=on]:shadow-sm data-[state=on]:ring-1 data-[state=on]:ring-foreground/10 data-[state=on]:hover:bg-card',
  'dark:data-[state=on]:bg-white/12 dark:data-[state=on]:ring-white/10 dark:data-[state=on]:hover:bg-white/12',
);

/** Маржа от цены при наценке m: m / (100 + m) — «33,3 %» при 50 % */
export const marginOf = (m: number): number => (m > -100 ? (m / (100 + m)) * 100 : 0);

/** «= маржа 33,3 % от цены» */
export const marginLine = (m: number): string => `= маржа ${pct1(marginOf(m))} от цены`;

export function MarkupControl({ className }: { className?: string }): ReactElement {
  const m = useStore((s) => s.order.markupPct);
  const preset = MARKUP_PRESETS.includes(m) ? String(m) : '';
  return (
    <div className={cn('flex flex-wrap items-center gap-2', className)}>
      <ToggleGroup
        type="single"
        size="sm"
        spacing={0.5}
        value={preset}
        onValueChange={(v) => v && setMarkup(Number(v))}
        aria-label="Наценка, пресеты"
        className="rounded-lg bg-muted p-0.5 ring-1 ring-foreground/5 ring-inset"
      >
        {MARKUP_PRESETS.map((p) => (
          <ToggleGroupItem key={p} value={String(p)} aria-label={`Наценка ${p} %`} className={SEGMENT}>
            {`${p}${NBSP}%`}
          </ToggleGroupItem>
        ))}
      </ToggleGroup>
      <NumInput
        value={m}
        onChange={setMarkup}
        max={1000}
        suffix="%"
        aria-label="Своя наценка, %"
        // своя наценка (не пресет) — поле и есть выбранное значение: выделено
        className={cn('w-18', !preset && 'border-foreground/25 ring-2 ring-ring/15')}
      />
    </div>
  );
}
