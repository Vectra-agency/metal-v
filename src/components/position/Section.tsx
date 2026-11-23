// Общие детали разделов карточки позиции: заголовок раздела (справа — счётчик, статус или действие), строка
// «подпись — значение», плитка показателя и чип-подсказка. Один ритм и одни отступы для всех разделов.
import type { ComponentProps, ReactElement, ReactNode } from 'react';
import { cn } from '@/lib/utils.ts';

export interface SectionProps extends Omit<ComponentProps<'section'>, 'title'> {
  headingId: string; // id заголовка — для aria-labelledby (на него же ссылаются переходы из замечаний)
  title: ReactNode;
  aside?: ReactNode; // справа от заголовка
}

export function Section({ headingId, title, aside, className, children, ...rest }: SectionProps): ReactElement {
  return (
    <section aria-labelledby={headingId} className={cn('space-y-3', className)} {...rest}>
      <div className="flex min-h-7 flex-wrap items-center justify-between gap-x-3 gap-y-1">
        <h3 id={headingId} className="text-sm font-semibold tracking-tight">
          {title}
        </h3>
        {aside}
      </div>
      {children}
    </section>
  );
}

/** Плитка показателя: подпись мелко, значение крупнее (площадь, длина реза, отверстие…) */
export function Stat({ label, children, tone, className }: { label: ReactNode; children: ReactNode; tone?: string; className?: string }): ReactElement {
  return (
    <div className={cn('min-w-0 rounded-lg bg-surface px-3 py-2', className)}>
      <dt className="truncate text-xs text-muted-foreground">{label}</dt>
      <dd className={cn('mt-0.5 text-sm font-medium tabular-nums', tone)}>{children}</dd>
    </div>
  );
}

/** Сетка «подпись — значение» (подписи одной ширины, значения выровнены по левому краю) */
export function KvGrid({ className, children }: { className?: string; children: ReactNode }): ReactElement {
  return <dl className={cn('grid grid-cols-[5.25rem_minmax(0,1fr)] gap-x-3 gap-y-2 text-sm sm:grid-cols-[6.5rem_minmax(0,1fr)]', className)}>{children}</dl>;
}

export function Kv({ label, children, className }: { label: ReactNode; children: ReactNode; className?: string }): ReactElement {
  return (
    <div className="contents">
      <dt className="text-[13px] leading-5 text-muted-foreground">{label}</dt>
      <dd className={cn('min-w-0 leading-5', className)}>{children}</dd>
    </div>
  );
}

/** Тихий чип-подсказка рядом с полем: «штамп PDF», «линий гиба в файле: 7» */
export const CHIP = 'inline-flex h-5 shrink-0 items-center gap-1 rounded-full px-2 text-[11px] font-medium whitespace-nowrap [&_svg]:size-3 [&_svg]:shrink-0';
