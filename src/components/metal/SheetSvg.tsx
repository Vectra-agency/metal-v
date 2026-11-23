// Лист раскроя (перенесено из SheetsSection): лист, занятая часть, детали по габаритам. Деталь — с клавиатуры
// (Tab, Enter): наведение и фокус подсвечивают её и строку списка «Позиции группы», щелчок открывает карточку.
// Длинная полоса рулона переносится на несколько рядов (как строки текста): иначе 40 м рулона — нитка в 25 px.
// Высокий рисунок (почти квадратный кусок рулона) ужат по высоте — «Развернуть» показывает его во всю ширину.
import { memo, useId, useLayoutEffect, useRef, useState, type KeyboardEvent, type ReactElement } from 'react';
import { Maximize2, Minimize2 } from 'lucide-react';
import { Button } from '@/components/ui/button.tsx';
import { cn } from '@/lib/utils.ts';
import type { Placed, Sheet } from '@/core/nesting.ts';
import { n0, n2, plural } from '@/format.ts';
import { openPosition, setHighlight } from '@/store/actions.ts';

export interface SheetSvgProps {
  sheet: Sheet;
  index: number; // 0-based
  w: number; // длинная сторона листа, мм
  h: number;
  showUsed: boolean; // последний лист при списании «по раскрою»: занятая часть
  names: Map<string, string>; // id позиции → обозначение
  highlight: string | null;
  truncated: boolean; // раскладка по выборке — «*» в подписи
  coilWidth?: number; // рулон: w — длина размотки, подпись «Рулон 1500 · 2,35 м»
}

const CAP = 320; // px: выше — рисунок ужимается по высоте
const ROW_GAP = 0.14; // зазор между рядами полосы — доля ширины рулона

/** Рядов у полосы рулона length × width (мм) при ширине рисунка px: как можно больше (детали крупнее), пока рисунок
 *  не выше предела — 0,42 ширины, но не меньше 200 px (телефон) и не больше CAP */
function coilRows(length: number, width: number, px: number): number {
  const w = px > 0 ? px : 800; // до первого замера — как на компьютере
  const limit = Math.max(200, Math.min(CAP, w * 0.42));
  let rows = 1;
  for (let n = 2; n <= 12; n++) {
    const height = (w * (n * width + (n - 1) * width * ROW_GAP) * n) / length;
    if (height > limit) break;
    rows = n;
  }
  return rows;
}

function onPartKey(e: KeyboardEvent<SVGRectElement>, id: string) {
  if (e.key !== 'Enter' && e.key !== ' ') return;
  e.preventDefault();
  openPosition(id);
}

/** Деталь на листе. Кусок детали, перенесённый на следующий ряд полосы, — только для мыши (без второго Tab) */
function Part({ pl, name, on, primary }: { pl: Placed; name: string; on: boolean; primary: boolean }): ReactElement {
  const label = `${name} — ${n0(pl.w)}×${n0(pl.h)} мм`;
  return (
    <rect
      x={pl.x}
      y={pl.y}
      width={pl.w}
      height={pl.h}
      tabIndex={primary ? 0 : undefined}
      role={primary ? 'button' : undefined}
      aria-label={primary ? label : undefined}
      aria-hidden={primary ? undefined : true}
      data-part={pl.key}
      vectorEffect="non-scaling-stroke"
      strokeWidth={on ? 2 : 1}
      className={cn(
        'cursor-pointer outline-none transition-[fill,stroke] duration-150',
        on ? 'fill-cut/25 stroke-cut' : 'fill-metal/15 stroke-metal/90',
        'focus-visible:fill-cut/25 focus-visible:stroke-ring focus-visible:[stroke-width:3]',
      )}
      onMouseEnter={() => setHighlight(pl.key)}
      onMouseLeave={() => setHighlight(null)}
      onFocus={primary ? () => setHighlight(pl.key) : undefined}
      onBlur={primary ? () => setHighlight(null) : undefined}
      onClick={() => openPosition(pl.key)}
      onKeyDown={primary ? (e) => onPartKey(e, pl.key) : undefined}
    >
      {primary && <title>{label}</title>}
    </rect>
  );
}

export const SheetSvg = memo(function SheetSvg({ sheet, index, w, h, showUsed, names, highlight, truncated, coilWidth }: SheetSvgProps): ReactElement {
  const coil = coilWidth != null;
  const title = coil ? `Рулон ${coilWidth}` : `Лист ${index + 1}`;
  const uid = useId().replace(/[^\w-]/g, '');

  // ширина рисунка: от неё — число рядов полосы; выше CAP по высоте — ужать и показать «Развернуть»
  const box = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  const [expanded, setExpanded] = useState(false);
  useLayoutEffect(() => {
    const el = box.current;
    if (!el || !coil) return;
    const ro = new ResizeObserver(([e]) => setWidth(Math.round(e.contentRect.width)));
    ro.observe(el);
    return () => ro.disconnect();
  }, [coil]);
  const rows = coil ? coilRows(w, h, width) : 1;
  const rowLen = w / rows;
  const gap = rows > 1 ? h * ROW_GAP : 0;
  const vbH = rows * h + (rows - 1) * gap;
  const tall = coil && (width * vbH) / rowLen > CAP + 1;

  const rowParts = (r: number) => {
    const x0 = r * rowLen;
    const x1 = x0 + rowLen;
    return sheet.placed.map((pl, k) => {
      if (pl.x >= x1 || pl.x + pl.w <= x0) return null;
      // основной кусок — в ряду, где деталь начинается
      const primary = Math.min(rows - 1, Math.floor(pl.x / rowLen)) === r;
      return <Part key={k} pl={pl} name={names.get(pl.key) ?? pl.key} on={highlight === pl.key} primary={primary} />;
    });
  };

  return (
    <figure className="flex min-w-0 flex-col gap-1.5">
      <div ref={box} className="min-w-0">
        <svg
          viewBox={`0 0 ${rowLen} ${vbH}`}
          preserveAspectRatio="xMidYMid meet"
          role="group"
          aria-label={title}
          className={cn('block h-auto w-full overflow-visible', tall && !expanded && 'max-h-80')}
        >
          {showUsed && (
            <defs>
              {/* остаток последнего листа (деловой) — штриховкой */}
              <pattern id={`${uid}-rest`} patternUnits="userSpaceOnUse" width={h / 16} height={h / 16} patternTransform="rotate(45)">
                <rect width={h / 16} height={h / 16} className="fill-card" />
                <line x1={h / 32} y1={0} x2={h / 32} y2={h / 16} strokeWidth={h / 110} className="stroke-foreground/15" />
              </pattern>
            </defs>
          )}
          {rows === 1 ? (
            <>
              <rect
                x={0}
                y={0}
                width={w}
                height={h}
                fill={showUsed ? `url(#${uid}-rest)` : undefined}
                className={cn('stroke-foreground/25', !showUsed && 'fill-card')}
                vectorEffect="non-scaling-stroke"
                strokeWidth={1}
              />
              {showUsed && <rect x={0} y={0} width={sheet.usedLength} height={sheet.usedWidth} className="fill-card" />}
              {rowParts(0)}
            </>
          ) : (
            Array.from({ length: rows }, (_, r) => {
              const x0 = r * rowLen;
              return (
                <g key={r} transform={`translate(${-x0} ${r * (h + gap)})`}>
                  <clipPath id={`${uid}-r${r}`}>
                    <rect x={x0} y={-h * 0.02} width={rowLen} height={h * 1.04} />
                  </clipPath>
                  <rect x={x0} y={0} width={rowLen} height={h} className="fill-card stroke-foreground/25" vectorEffect="non-scaling-stroke" strokeWidth={1} />
                  <g clipPath={`url(#${uid}-r${r})`}>{rowParts(r)}</g>
                </g>
              );
            })
          )}
        </svg>
      </div>
      <figcaption className="flex min-h-6 flex-wrap items-center justify-between gap-x-3 text-xs text-muted-foreground tabular-nums">
        <span>
          <span className="font-medium text-foreground/80">
            {title}
            {truncated ? '*' : ''}
            {coil ? ` × ${n2(sheet.usedLength / 1000)} м` : ''}
          </span>{' '}
          · {sheet.placed.length} шт{rows > 1 ? ` · показан в ${rows} ${plural(rows, 'ряд', 'ряда', 'рядов')}` : ''}
        </span>
        {(tall || expanded) && (
          <Button variant="ghost" size="xs" className="-mr-1.5 text-muted-foreground" aria-expanded={expanded} onClick={() => setExpanded((v) => !v)}>
            {expanded ? <Minimize2 data-icon="inline-start" /> : <Maximize2 data-icon="inline-start" />}
            {expanded ? 'Свернуть' : 'Развернуть'}
          </Button>
        )}
      </figcaption>
    </figure>
  );
});
