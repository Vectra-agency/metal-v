// Марка сервиса: синий квадрат «металл» с профилем гиба (∧) и линией реза (пунктир) — тот же рисунок, что в значке
// вкладки (index.html). <BrandMark /> — только знак; <BrandLockup /> — знак + «Расчёт деталей» и подпись.
import { useId, type ReactElement } from 'react';
import { cn } from '@/lib/utils.ts';

export function BrandMark({ className, size = 28 }: { className?: string; size?: number }): ReactElement {
  const id = useId();
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" aria-hidden className={cn('shrink-0', className)}>
      <defs>
        <linearGradient id={`${id}-g`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="oklch(0.66 0.16 256)" />
          <stop offset="1" stopColor="oklch(0.5 0.17 258)" />
        </linearGradient>
        <linearGradient id={`${id}-s`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#fff" stopOpacity="0.28" />
          <stop offset="0.5" stopColor="#fff" stopOpacity="0" />
        </linearGradient>
      </defs>
      <rect width="32" height="32" rx="8" fill={`url(#${id}-g)`} />
      <rect width="32" height="32" rx="8" fill={`url(#${id}-s)`} />
      <rect x="0.5" y="0.5" width="31" height="31" rx="7.5" fill="none" stroke="#000" strokeOpacity="0.12" />
      <path d="M8 21.5 16 9l8 12.5" fill="none" stroke="#fff" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M6.5 24h19" stroke="#fff" strokeOpacity="0.55" strokeWidth="2" strokeLinecap="round" strokeDasharray="2.5 2.5" />
    </svg>
  );
}

/** Знак + название; подпись «металл · лазер · гибка» — с showTagline */
export function BrandLockup({ className, showTagline = false }: { className?: string; showTagline?: boolean }): ReactElement {
  return (
    <span className={cn('flex shrink-0 items-center gap-2.5', className)}>
      <BrandMark />
      <span className="flex flex-col leading-none">
        <span className="text-[0.9375rem] font-semibold tracking-[-0.015em] whitespace-nowrap">Расчёт деталей</span>
        {showTagline && <span className="mt-1 text-[0.6875rem] font-medium whitespace-nowrap text-muted-foreground">металл · лазер · гибка</span>}
      </span>
    </span>
  );
}
