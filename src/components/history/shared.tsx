// Общее для истории заказов: отклонение расчёта от счёта цеха (значок и оценка), название цеха, подпись счёта,
// таблица в карточке с липкой шапкой.
import type { ReactElement, ReactNode } from 'react';
import { cn } from '@/lib/utils.ts';
import { dateDay, NBSP } from '@/format.ts';

/** Отклонение нашего расчёта от счёта, % (+ — расчёт выше счёта); null — сравнивать не с чем */
export function diffPct(calc: number | null | undefined, fact: number | null | undefined): number | null {
  if (calc == null || fact == null || !(fact > 0) || !Number.isFinite(calc)) return null;
  return ((calc - fact) / fact) * 100;
}

export type DiffTone = 'ok' | 'warn' | 'danger';

/** До 10 % — сходится, до 25 % — заметно, больше — расчёт неверен */
export const diffTone = (d: number): DiffTone => (Math.abs(d) <= 10 ? 'ok' : Math.abs(d) <= 25 ? 'warn' : 'danger');

export const TONE_LABEL: Record<DiffTone, string> = { ok: 'Сходится', warn: 'Заметно', danger: 'Расчёт неверен' };
export const TONE_RANGE: Record<DiffTone, string> = { ok: `до 10${NBSP}%`, warn: `10–25${NBSP}%`, danger: `больше 25${NBSP}%` };
const TONE_BADGE: Record<DiffTone, string> = { ok: 'bg-ok-soft text-ok', warn: 'bg-warn-soft text-warn', danger: 'bg-danger-soft text-danger' };
/** Заливка метки (точка легенды, доля полосы) */
export const TONE_FILL: Record<DiffTone, string> = { ok: 'bg-ok', warn: 'bg-warn', danger: 'bg-danger' };

/** «−4 %» с цветом: до 10 % — сходится, до 25 % — заметно, больше — расчёт неверен */
export function DiffBadge({ calc, fact, className, title }: { calc: number | null | undefined; fact: number | null | undefined; className?: string; title?: string }): ReactElement | null {
  const d = diffPct(calc, fact);
  if (d == null) return null;
  const r = Math.round(d);
  const text = r === 0 ? `0${NBSP}%` : `${r > 0 ? '+' : '−'}${Math.abs(r)}${NBSP}%`;
  const hint = title ?? (r === 0 ? 'Расчёт совпал со счётом цеха' : `Наш расчёт ${r > 0 ? 'выше' : 'ниже'} счёта цеха на ${Math.abs(r)}${NBSP}%`);
  return (
    <span
      className={cn('inline-flex h-5 items-center rounded-md px-1.5 text-xs font-medium whitespace-nowrap tabular-nums', TONE_BADGE[diffTone(d)], className)}
      title={hint}
    >
      {text}
      <span className="sr-only">: {hint}</span>
    </span>
  );
}

/** «ООО "ЛАЗЕРНАЯ РЕЗКА СПБ"» → «ЛАЗЕРНАЯ РЕЗКА СПБ» */
export function supplierName(s: string | null | undefined): string {
  return (s ?? '')
    .replace(/^(ООО|ОАО|ЗАО|ПАО|АО|ИП)\s+/i, '')
    .replace(/^["«]|["»]$/g, '')
    .replace(/[«»"]/g, '')
    .trim();
}

/** «№ 9885 от 05.10.2026» */
export function invoiceTitle(inv: { number: string; date: string | null }): string {
  return `№${NBSP}${inv.number || 'б/н'}${inv.date ? ` от ${dateDay(inv.date)}` : ''}`;
}

// ---------- таблица ----------

/** Таблица в карточке: углы обрезает overflow-clip (не мешает липкой шапке — прокручивается панель или окно);
 *  широкая таблица (minWidth) на узком экране прокручивается вбок внутри карточки */
export function TableCard({ minWidth, fixed, className, children }: { minWidth?: number; fixed?: boolean; className?: string; children: ReactNode }): ReactElement {
  return (
    <div className={cn('surface-card w-full', minWidth ? 'max-md:overflow-x-auto md:overflow-clip' : 'overflow-clip', className)}>
      <table data-slot="table" className={cn('w-full caption-bottom text-[13px]', fixed && 'table-fixed')} style={minWidth ? { minWidth } : undefined}>
        {children}
      </table>
    </div>
  );
}

/** Шапка: липкая, на своём фоне; линия снизу — тенью (рамка sticky-строки в таблице с border-collapse уезжает вместе с телом) */
export const THEAD = 'sticky top-0 z-10 bg-surface [&_tr]:border-0 [&_th]:shadow-[inset_0_-1px_0_var(--border)]';
