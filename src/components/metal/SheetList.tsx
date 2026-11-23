// «Список листов»: что взять под заказ по каждой группе «материал + толщина» — рулон 1500 × длина или листы
// 1500×3000 × N шт (правила — «Расценки» → «Раскрой и НДС» → «Листы металла»), масса и стоимость металла,
// выбран лист автоматически по правилу или вручную. Название группы ведёт к её карточке ниже.
import type { ReactElement } from 'react';
import { Cylinder, RectangleHorizontal, Settings2 } from 'lucide-react';
import { Badge } from '@/components/ui/badge.tsx';
import { Table, TableBody, TableCell, TableFooter, TableHead, TableHeader, TableRow } from '@/components/ui/table.tsx';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip.tsx';
import { CatDot } from '@/components/common/CostBar.tsx';
import { Pencil } from '@/components/common/icons.ts';
import { ruleText, type GroupResult, type OrderResult } from '@/core/pricing.ts';
import { kg, rub0, thick } from '@/format.ts';
import { openSheet } from '@/store/actions.ts';
import { useStore } from '@/store/store.ts';
import { revealGroupCard, sheetTake } from './GroupCard.tsx';

const num = 'text-right tabular-nums whitespace-nowrap';

/** Масса металла, который берём: рулон — вся ширина × размотка, листы — целые листы раскроя */
function takenKg(g: GroupResult): number {
  const c = g.chosen;
  if (c.offer.coil) return (c.coilM ?? 0) * c.sheetKg;
  return c.nest.sheets.length * c.sheetKg;
}

function Choice({ g }: { g: GroupResult }): ReactElement {
  if (!g.autoChosen) {
    return (
      <Badge variant="secondary">
        <Pencil aria-hidden />
        вручную
      </Badge>
    );
  }
  return <span className="text-xs text-muted-foreground">{g.chosen.offer.rule ? 'по правилу' : 'авто'}</span>;
}

export function SheetList({ res }: { res: OrderResult }): ReactElement {
  const rules = useStore((s) => s.settings.sheetRules);
  const totalKg = res.groups.reduce((a, g) => a + takenKg(g), 0);
  const totalCost = res.groups.reduce((a, g) => a + g.materialCost, 0);
  return (
    <section aria-labelledby="sheet-list-h" className="surface-card overflow-hidden">
      <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-2 px-4 pt-4 pb-2">
        <div className="min-w-0">
          <h3 id="sheet-list-h" className="text-base font-semibold tracking-tight">
            Список листов
          </h3>
          <p className="text-xs text-muted-foreground">Что взять под заказ — по группе «материал + толщина»</p>
        </div>
        <Tooltip>
          <TooltipTrigger asChild>
            <button
              type="button"
              onClick={() => openSheet({ kind: 'settings', tab: 'nest' })}
              className="-mr-1.5 inline-flex max-w-full items-start gap-1.5 rounded-md px-1.5 py-1 text-left text-xs text-muted-foreground transition-colors hover:bg-foreground/[0.05] hover:text-foreground focus-ring"
            >
              <Settings2 aria-hidden className="mt-px size-3.5 shrink-0" />
              <span>Правила: {rules.map((r) => ruleText({ sheetRules: rules }, r)).join('; ')}</span>
            </button>
          </TooltipTrigger>
          <TooltipContent>Изменить — «Расценки» → «Раскрой и НДС»</TooltipContent>
        </Tooltip>
      </div>
      <Table className="text-[13px]">
        <TableHeader>
          <TableRow className="hover:bg-transparent">
            <TableHead className="pl-4">Материал</TableHead>
            <TableHead className="text-right max-sm:hidden">Толщина</TableHead>
            <TableHead className="max-sm:hidden">Что взять</TableHead>
            <TableHead className="text-right max-sm:hidden">Масса металла</TableHead>
            <TableHead className="text-right">
              <span className="inline-flex items-center gap-1.5">
                <CatDot cat="material" />
                Металл в расчёте
              </span>
            </TableHead>
            <TableHead className="pr-4 max-sm:hidden">Выбор</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {res.groups.map((g) => {
            const c = g.chosen;
            const Icon = c.offer.coil ? Cylinder : RectangleHorizontal;
            return (
              <TableRow key={g.key}>
                <TableCell className="py-2.5 pl-4 whitespace-normal">
                  <button
                    type="button"
                    onClick={() => revealGroupCard(g.key)}
                    title="Показать группу на этой вкладке"
                    className="rounded-sm text-left font-medium underline-offset-2 hover:underline focus-ring"
                  >
                    {g.material.label}
                  </button>
                  {/* телефон: толщина, что взять, масса и выбор — второй строкой */}
                  <div className="mt-0.5 text-xs text-muted-foreground tabular-nums sm:hidden">
                    {thick(g.t)} · {sheetTake(c)} · {kg(takenKg(g))} · {g.autoChosen ? (c.offer.rule ? 'по правилу' : 'авто') : 'вручную'}
                  </div>
                </TableCell>
                <TableCell className={`${num} max-sm:hidden`}>{thick(g.t)}</TableCell>
                <TableCell className="whitespace-nowrap tabular-nums max-sm:hidden">
                  <span className="inline-flex items-center gap-2 font-medium">
                    <Icon aria-hidden className="size-3.5 shrink-0 text-muted-foreground" />
                    {sheetTake(c)}
                  </span>
                </TableCell>
                <TableCell className={`${num} max-sm:hidden`}>{kg(takenKg(g))}</TableCell>
                <TableCell className={`${num} font-medium`}>{rub0(g.materialCost)}</TableCell>
                <TableCell className="pr-4 max-sm:hidden">
                  <Choice g={g} />
                </TableCell>
              </TableRow>
            );
          })}
        </TableBody>
        {res.groups.length > 1 && (
          <TableFooter>
            <TableRow className="hover:bg-transparent">
              <TableCell className="pl-4 text-muted-foreground">Всего</TableCell>
              <TableCell className="max-sm:hidden" />
              <TableCell className="max-sm:hidden" />
              <TableCell className={`${num} max-sm:hidden`}>{kg(totalKg)}</TableCell>
              <TableCell className={`${num} font-semibold`}>{rub0(totalCost)}</TableCell>
              <TableCell className="pr-4 max-sm:hidden" />
            </TableRow>
          </TableFooter>
        )}
      </Table>
    </section>
  );
}
