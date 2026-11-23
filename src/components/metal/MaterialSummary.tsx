// Сводка по материалам (перенесено из SheetsSection): материал и толщина — позиции, штуки, масса, металл, резка,
// гибка, доп. работы, итого. Те же числа, что раньше; ноль гибки и доп. работ — «—». Цветные точки в шапке и полоса
// долей — те же категории, что в полосе итогов; строка «Всего» — от двух групп.
import type { ReactElement } from 'react';
import { Table, TableBody, TableCell, TableFooter, TableHead, TableHeader, TableRow } from '@/components/ui/table.tsx';
import { CatDot, CostBar, type CatKey } from '@/components/common/CostBar.tsx';
import { cn } from '@/lib/utils.ts';
import type { OrderResult, PosResult } from '@/core/pricing.ts';
import { kg, n0, rub0, thick } from '@/format.ts';

const dash = (v: number) => (v ? rub0(v) : '—');
const num = 'text-right tabular-nums whitespace-nowrap';
// уже 1024 px таблица прокручивается вбок — название материала остаётся на месте
const stick = 'max-lg:sticky max-lg:left-0 max-lg:z-10 max-lg:bg-card';

interface Sums {
  count: number;
  qty: number;
  kg: number;
  material: number;
  cut: number;
  bend: number;
  extras: number;
  total: number;
}

interface Row extends Sums {
  key: string;
  label: string;
  t: number;
}

const ZERO: Sums = { count: 0, qty: 0, kg: 0, material: 0, cut: 0, bend: 0, extras: 0, total: 0 };

const add = (a: Sums, b: Sums): Sums => ({
  count: a.count + b.count,
  qty: a.qty + b.qty,
  kg: a.kg + b.kg,
  material: a.material + b.material,
  cut: a.cut + b.cut,
  bend: a.bend + b.bend,
  extras: a.extras + b.extras,
  total: a.total + b.total,
});

function rowOf(key: string, label: string, t: number, partsKg: number, ps: PosResult[]): Row {
  const sum = (f: (p: PosResult) => number) => ps.reduce((a, p) => a + f(p), 0);
  return {
    key,
    label,
    t,
    count: ps.length,
    qty: sum((p) => p.qty),
    kg: partsKg,
    material: sum((p) => p.sum.material),
    cut: sum((p) => p.sum.cut + p.sum.pierce),
    bend: sum((p) => p.sum.bend),
    extras: sum((p) => p.sum.extras),
    total: sum((p) => p.sum.total),
  };
}

function CatHead({ cat, children }: { cat: CatKey; children: string }): ReactElement {
  return (
    <TableHead className="text-right">
      <span className="inline-flex items-center gap-1.5">
        <CatDot cat={cat} />
        {children}
      </span>
    </TableHead>
  );
}

export function MaterialSummary({ res }: { res: OrderResult }): ReactElement {
  const rows = res.groups.map((g) =>
    rowOf(
      g.key,
      g.material.label,
      g.t,
      g.partsKg,
      g.positionIds.map((id) => res.positions.get(id)).filter((p) => !!p),
    ),
  );
  const all = rows.reduce<Sums>(add, ZERO);

  return (
    <section aria-labelledby="material-summary-h" className="surface-card overflow-hidden">
      <div className="px-4 pt-4 pb-2">
        <h3 id="material-summary-h" className="text-base font-semibold tracking-tight">
          Сводка по материалам
        </h3>
        <p className="text-xs text-muted-foreground">Себестоимость групп: металл, резка, гибка и доп. работы</p>
      </div>
      <Table className="text-[13px]">
        <TableHeader>
          <TableRow className="hover:bg-transparent">
            <TableHead className={cn('pl-4', stick)}>Материал</TableHead>
            <TableHead className="text-right">Толщина</TableHead>
            <TableHead className="text-right">Позиций</TableHead>
            <TableHead className="text-right">Шт</TableHead>
            <TableHead className="text-right">Масса деталей</TableHead>
            <CatHead cat="material">Металл</CatHead>
            <CatHead cat="cut">Резка</CatHead>
            <CatHead cat="bend">Гибка</CatHead>
            <CatHead cat="extras">Доп.</CatHead>
            <TableHead className="w-28 max-xl:hidden">
              <span className="sr-only">Доли себестоимости</span>
            </TableHead>
            <TableHead className="pr-4 text-right">Итого</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {rows.map((r) => (
            <TableRow key={r.key}>
              <TableCell className={cn('py-2.5 pl-4 font-medium', stick)}>{r.label}</TableCell>
              <TableCell className={num}>{thick(r.t)}</TableCell>
              <TableCell className={num}>{r.count}</TableCell>
              <TableCell className={num}>{n0(r.qty)}</TableCell>
              <TableCell className={num}>{kg(r.kg)}</TableCell>
              <TableCell className={num}>{rub0(r.material)}</TableCell>
              <TableCell className={num}>{rub0(r.cut)}</TableCell>
              <TableCell className={cn(num, !r.bend && 'text-muted-foreground')}>{dash(r.bend)}</TableCell>
              <TableCell className={cn(num, !r.extras && 'text-muted-foreground')}>{dash(r.extras)}</TableCell>
              <TableCell className="max-xl:hidden">
                <CostBar parts={{ material: r.material, cut: r.cut, bend: r.bend, extras: r.extras }} className="w-24" />
              </TableCell>
              <TableCell className={cn(num, 'pr-4 font-semibold')}>{rub0(r.total)}</TableCell>
            </TableRow>
          ))}
        </TableBody>
        {rows.length > 1 && (
          <TableFooter>
            <TableRow className="hover:bg-transparent">
              <TableCell className={cn('pl-4 text-muted-foreground', 'max-lg:sticky max-lg:left-0 max-lg:z-10 max-lg:bg-surface')}>
                Всего{res.totals.delivery > 0 ? ' (без доставки)' : ''}
              </TableCell>
              <TableCell />
              <TableCell className={num}>{all.count}</TableCell>
              <TableCell className={num}>{n0(all.qty)}</TableCell>
              <TableCell className={num}>{kg(all.kg)}</TableCell>
              <TableCell className={num}>{rub0(all.material)}</TableCell>
              <TableCell className={num}>{rub0(all.cut)}</TableCell>
              <TableCell className={num}>{dash(all.bend)}</TableCell>
              <TableCell className={num}>{dash(all.extras)}</TableCell>
              <TableCell className="max-xl:hidden">
                <CostBar parts={{ material: all.material, cut: all.cut, bend: all.bend, extras: all.extras }} className="w-24" />
              </TableCell>
              <TableCell className={cn(num, 'pr-4 font-semibold')}>{rub0(all.total)}</TableCell>
            </TableRow>
          </TableFooter>
        )}
      </Table>
    </section>
  );
}
