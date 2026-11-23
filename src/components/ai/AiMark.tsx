// Общий «фиолетовый язык» ИИ: плитка-значок, плашки статуса и стиль кнопки «Принять …» предложения ИИ.
// Цвет ai — только для того, что изменил или предлагает ИИ; остальное — нейтральный графит.
import type { ComponentProps, ReactElement } from 'react';
import type { LucideIcon } from 'lucide-react';
import { Sparkles } from 'lucide-react';
import { cn } from '@/lib/utils.ts';

const TILE = {
  sm: 'size-6 rounded-md [&>svg]:size-3.5',
  md: 'size-8 rounded-lg [&>svg]:size-4',
  lg: 'size-10 rounded-xl [&>svg]:size-5',
} as const;

/** Плитка со значком: мягкий фиолетовый фон и тонкая рамка того же тона */
export function AiTile({ size = 'md', icon: Icon = Sparkles, className }: { size?: keyof typeof TILE; icon?: LucideIcon; className?: string }): ReactElement {
  return (
    <span aria-hidden className={cn('grid shrink-0 place-items-center bg-ai-soft text-ai ring-1 ring-ai/15 ring-inset', TILE[size], className)}>
      <Icon />
    </span>
  );
}

const PILL = {
  neutral: 'bg-surface text-muted-foreground ring-foreground/8',
  ai: 'bg-ai-soft text-ai ring-ai/20',
  warn: 'bg-warn-soft text-warn ring-warn/25',
  danger: 'bg-danger-soft text-danger ring-danger/20',
  ok: 'bg-ok-soft text-ok ring-ok/20',
} as const;
export type PillTone = keyof typeof PILL;

/** Плашка статуса (h-6, скруглённая): «Уверенность: средняя», «Устарел», «Идёт анализ · 0:12» */
export function Pill({ tone = 'neutral', className, ...props }: ComponentProps<'span'> & { tone?: PillTone }): ReactElement {
  return (
    <span
      className={cn(
        'inline-flex h-6 shrink-0 items-center gap-1.5 rounded-full px-2.5 text-xs font-medium whitespace-nowrap tabular-nums ring-1 ring-inset [&>svg]:size-3.5 [&>svg]:shrink-0',
        PILL[tone],
        className,
      )}
      {...props}
    />
  );
}

/** «Принять …» для предложения ИИ — к Button variant="ghost": мягкая фиолетовая кнопка («Отклонить» рядом — без рамки) */
export const AI_ACCEPT = 'bg-ai-soft text-ai ring-1 ring-ai/20 ring-inset hover:bg-ai/15 hover:text-ai dark:hover:bg-ai/20';

/** Отклонить / второстепенное действие замечания: приглушённый текст без рамки */
export const QUIET = 'text-muted-foreground hover:text-foreground';

/** Телефон: мелкие кнопки строк чуть выше, а зона нажатия — ещё на 6 px сверху и снизу (≈ 40 px) */
export const TOUCH = 'max-md:relative max-md:h-7 max-md:after:absolute max-md:after:inset-x-0 max-md:after:-inset-y-1.5';
