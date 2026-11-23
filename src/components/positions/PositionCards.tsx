// Позиции на телефоне (< 768 px): карточки только для чтения; нажатие открывает карточку позиции снизу.
// Карточка: эскиз, обозначение и проверка, материал · толщина · кол-во с отметками, цена за штуку и сумма (крупнее).
import { useState, type ReactElement } from 'react';
import { ListFilter, SearchX } from 'lucide-react';
import { Button } from '@/components/ui/button.tsx';
import { Empty, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from '@/components/ui/empty.tsx';
import { HistoryMark } from '@/components/history/HistoryMatches.tsx';
import { Money } from '@/components/common/Money.tsx';
import { getMaterial } from '@/core/materials.ts';
import { n0, NBSP, thick } from '@/format.ts';
import { cn } from '@/lib/utils.ts';
import { openPosition, setFilter, setSearch } from '@/store/actions.ts';
import { useDerived } from '@/store/derived.tsx';
import { useStore } from '@/store/store.ts';
import { CHIP, CHIP_MUTED } from './chip.ts';
import { PartName } from './PartName.tsx';
import { noGeomText } from './PositionRow.tsx';
import { rowsFor, visibleRows, type RowModel } from './rowModel.ts';
import { StatusCell } from './StatusCell.tsx';
import { Thumb } from './Thumb.tsx';

const PAGE = 300;

function Card({ m, active, kop }: { m: RowModel; active: boolean; kop: boolean }): ReactElement {
  const p = m.pos;
  const off = !!p.disabled;
  const aiMarks = m.changes.length;
  const problem = m.items.some((i) => i.severity === 'problem');
  return (
    <li>
      <button
        type="button"
        onClick={() => openPosition(m.base.id)}
        className={cn(
          'focus-ring relative flex w-full items-start gap-3 overflow-hidden rounded-xl bg-card p-3 text-left text-sm shadow-xs ring-1 ring-foreground/8',
          'transition-[background-color,box-shadow] duration-150 active:bg-surface',
          active && 'bg-[color-mix(in_oklab,var(--ring)_8%,var(--card))] ring-2 ring-ring/50',
        )}
      >
        {/* есть ошибка — красная полоса по левому краю */}
        {problem && <span aria-hidden className="absolute inset-y-0 left-0 w-[3px] bg-danger" />}
        <Thumb preview={p.preview} off={off} size="lg" />
        <div className="min-w-0 flex-1">
          <div className="flex items-start gap-2">
            <PartName index={m.index} name={p.name} off={off} className={cn('flex-1 leading-5', off && 'text-muted-foreground')} />
            <StatusCell items={m.items} inScope={m.inScope} className="shrink-0" />
          </div>
          <div className="mt-1 flex flex-wrap items-center gap-x-1.5 gap-y-1 text-xs text-muted-foreground">
            <span className="tabular-nums">
              {getMaterial(p.materialId).short} · {thick(p.thickness)} · {n0(p.qty)}
              {NBSP}шт
            </span>
            {!off && <HistoryMark id={m.base.id} />}
            {aiMarks > 0 && <span className={cn(CHIP, 'bg-ai-soft text-ai')}>✦ ИИ</span>}
            {m.offers.length > 0 && <span className={cn(CHIP, 'border border-dashed border-ai text-ai')}>✦ предложений: {m.offers.length}</span>}
            {off && <span className={CHIP_MUTED}>исключена</span>}
          </div>
          {m.unpriced ? (
            <div className="mt-2 text-xs font-medium text-danger">{noGeomText(p)} — цена не посчитана</div>
          ) : (
            <div className="mt-2 flex items-baseline justify-between gap-2 tabular-nums">
              <span className="text-xs text-muted-foreground">
                <Money value={m.line?.price} kop={kop} className={cn('font-medium', !off && 'text-foreground')} />
                /шт
              </span>
              <Money value={m.line?.sum} kop={kop} className={cn('text-[15px] font-semibold', off && 'text-muted-foreground')} />
            </div>
          )}
        </div>
      </button>
    </li>
  );
}

export function PositionCards(): ReactElement {
  const d = useDerived();
  const kop = d.quote.settings.rounding === 'kop';
  const order = useStore((s) => s.order);
  const addedIds = useStore((s) => s.pipeline.addedIds);
  const filter = useStore((s) => s.ui.filter);
  const search = useStore((s) => s.ui.search);
  const sort = useStore((s) => s.ui.sort);
  const activeId = useStore((s) => (s.ui.sheet?.kind === 'position' ? s.ui.sheet.id : null));
  const [limit, setLimit] = useState(PAGE);
  const visible = visibleRows(rowsFor(order, d, addedIds), filter, search, sort, !!order.ai);
  const shown = visible.slice(0, limit);
  const pieces = d.quote.lines.reduce((a, l) => a + l.qty, 0);
  return (
    <div role="region" aria-label="Позиции" className="space-y-2">
      <ul className="space-y-2">
        {shown.map((m) => (
          <Card key={m.base.id} m={m} active={activeId === m.base.id} kop={kop} />
        ))}
      </ul>
      {!visible.length && (
        <Empty className="gap-4 border border-dashed bg-card/60 py-10">
          <EmptyHeader>
            <EmptyMedia variant="icon">{search ? <SearchX /> : <ListFilter />}</EmptyMedia>
            <EmptyTitle>{search ? 'Ничего не найдено' : 'В этом фильтре позиций нет'}</EmptyTitle>
            <EmptyDescription>{search ? `По запросу «${search}» позиций нет` : 'Выберите другой фильтр или покажите все позиции'}</EmptyDescription>
          </EmptyHeader>
          <Button
            variant="outline"
            onClick={() => {
              setFilter('all');
              setSearch('');
            }}
          >
            Показать все позиции
          </Button>
        </Empty>
      )}
      {visible.length > shown.length && (
        <Button variant="outline" className="h-10 w-full" onClick={() => setLimit((l) => l + PAGE)}>
          Показать ещё ({Math.min(PAGE, visible.length - shown.length)})
        </Button>
      )}
      {/* итог — сводной карточкой: число позиций и штук, крупно — цена клиенту */}
      <div className="surface-card flex items-end justify-between gap-3 px-4 py-3">
        <div className="min-w-0">
          <div className="label-caps">Итого</div>
          <div className="mt-1 text-sm text-muted-foreground tabular-nums">
            {n0(d.quote.lines.length)}
            {NBSP}поз. · {n0(pieces)}
            {NBSP}шт
          </div>
          {d.quote.unpriced > 0 && <span className={cn(CHIP, 'mt-1.5 bg-danger-soft text-danger')}>без цены: {d.quote.unpriced}</span>}
        </div>
        <div className="text-right">
          <div className="label-caps">Цена клиенту</div>
          <Money value={d.quote.total} kop={kop} className="mt-0.5 block text-xl font-semibold numeric-display" />
        </div>
      </div>
    </div>
  );
}
