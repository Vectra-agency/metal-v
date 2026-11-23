// Вкладка «Металл и раскрой» (ui-spec §2.11, перенесено из SheetsSection): что взять под заказ, сводка по материалам
// и группы «материал + толщина» с выбором листа, своей ценой, списанием и листами раскроя.
import type { ReactElement } from 'react';
import { LayoutGrid } from 'lucide-react';
import { Empty, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from '@/components/ui/empty.tsx';
import { Info } from '@/components/common/icons.ts';
import { useDerived } from '@/store/derived.tsx';
import { GroupCard } from './GroupCard.tsx';
import { MaterialSummary } from './MaterialSummary.tsx';
import { SheetList } from './SheetList.tsx';

export function MetalTab(): ReactElement {
  const { res, byId } = useDerived();
  if (!res.groups.length) {
    return (
      <Empty className="surface-card min-h-64 border-0 bg-dots">
        <EmptyHeader>
          <EmptyMedia variant="icon" className="bg-card shadow-xs ring-1 ring-foreground/8">
            <LayoutGrid />
          </EmptyMedia>
          <EmptyTitle>Нет позиций в расчёте</EmptyTitle>
          <EmptyDescription>Включите позиции или добавьте чертежи — здесь появятся листы раскроя и металл по группам.</EmptyDescription>
        </EmptyHeader>
      </Empty>
    );
  }
  return (
    <div className="flex animate-fade-up flex-col gap-4">
      <p className="flex max-w-4xl items-start gap-2 text-xs text-muted-foreground">
        <Info aria-hidden className="mt-px size-3.5 shrink-0" />
        <span>
          Детали одного материала и толщины укладываются на листы (рулон — на полосу) по габаритам: это оценка сверху, реальный раскрой по контуру плотнее.
          Стоимость металла группы делится между деталями пропорционально габаритной площади.
        </span>
      </p>
      <SheetList res={res} />
      <MaterialSummary res={res} />
      <div className="grid gap-4 2xl:grid-cols-2">
        {res.groups.map((g) => (
          <GroupCard key={g.key} g={g} res={res} byId={byId} />
        ))}
      </div>
    </div>
  );
}
