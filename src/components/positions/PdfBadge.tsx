// Значок «PDF» / «DXF + PDF» со сверкой массы по чертежу: «✓ масса» или «⚠ масса +12,4 %».
// Сошлось или массы на чертеже нет — нейтральный мини-значок (галочка зелёная); расхождение — весь значок цвета статуса.
import type { ReactElement } from 'react';
import { Check, TriangleAlert } from '@/components/common/icons.ts';
import { kg, n1, NBSP } from '@/format.ts';
import { cn } from '@/lib/utils.ts';
import type { OrderPosition } from '@/order.ts';
import { pdfCheck } from '@/pdfImport.ts';
import { CHIP, CHIP_MUTED } from './chip.ts';

/** Отклонение массы: +12,4 % / −8 % (знак минус U+2212) */
export const massPct = (ratio: number) => `${ratio >= 1 ? '+' : '−'}${n1(Math.abs(ratio - 1) * 100)}${NBSP}%`;

export function PdfBadge({ p, className }: { p: OrderPosition; className?: string }): ReactElement | null {
  if (!p.pdf) return null;
  const c = pdfCheck(p);
  const label = !p.pdf.geometryFromPdf && p.source === 'dxf' ? 'DXF + PDF' : 'PDF';
  if (!c || c.status === 'unknown') {
    return (
      <span className={cn(CHIP_MUTED, className)} title="Распознано по PDF; массы на чертеже нет">
        {label}
      </span>
    );
  }
  const title = `Масса по контуру ${kg(c.calc)}, по чертежу ${c.drawing ? kg(c.drawing) : '—'}`;
  if (c.status === 'ok') {
    return (
      <span className={cn(CHIP_MUTED, className)} title={title}>
        {label}
        <span className="ml-0.5 inline-flex items-center gap-px text-ok">
          <Check aria-hidden className="size-3" strokeWidth={2.5} />
          <span className="sr-only">✓</span>
          масса
        </span>
      </span>
    );
  }
  return (
    <span className={cn(CHIP, c.status === 'bad' ? 'bg-danger-soft text-danger' : 'bg-warn-soft text-warn', className)} title={title}>
      {label}
      <span className="ml-0.5 inline-flex items-center gap-0.5">
        <TriangleAlert aria-hidden className="size-3" />
        <span className="sr-only">⚠</span>
        масса {c.ratio ? massPct(c.ratio) : ''}
      </span>
    </span>
  );
}
