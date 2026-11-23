// Строка над таблицей позиций: поиск («/»), фильтры с числами, «Колонки», «Деталь без чертежа».
// Поле поиска — id="positions-search" (на него ставит фокус клавиша «/»).
import type { ReactElement } from 'react';
import { ListFilter } from 'lucide-react';
import { Button } from '@/components/ui/button.tsx';
import { InputGroup, InputGroupAddon, InputGroupButton, InputGroupInput } from '@/components/ui/input-group.tsx';
import { Kbd } from '@/components/ui/kbd.tsx';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select.tsx';
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group.tsx';
import { Plus, Search, X } from '@/components/common/icons.ts';
import { useMediaQuery } from '@/hooks/useMediaQuery.ts';
import { cn } from '@/lib/utils.ts';
import { openDialog, setFilter, setSearch } from '@/store/actions.ts';
import { useDerived } from '@/store/derived.tsx';
import { useStore } from '@/store/store.ts';
import type { TableFilter } from '@/store/types.ts';
import { ColumnsMenu } from './ColumnsMenu.tsx';
import { FILTERS, filterCounts, rowsFor } from './rowModel.ts';

export const SEARCH_ID = 'positions-search';

// фильтры — сегменты на подложке: выбранный — белая «таблетка» с тенью (в тёмной теме — светлее подложки)
const SEGMENT = cn(
  'h-7 gap-1.5 rounded-md px-2.5 text-[13px] font-medium text-muted-foreground hover:bg-foreground/[0.04] hover:text-foreground',
  'data-[state=on]:bg-card data-[state=on]:text-foreground data-[state=on]:shadow-sm dark:data-[state=on]:bg-foreground/12',
);

/** Число у фильтра: есть что смотреть — цвет смысла (замечания, без цены, ИИ) или темнее подписи; ноль — тише
 *  (обычное начертание, серый — контраст AA сохраняется, без полупрозрачности) */
function countTone(f: TableFilter, n: number): string {
  if (!n) return 'font-normal text-muted-foreground';
  if (f === 'attention') return 'text-warn';
  if (f === 'unpriced') return 'text-danger';
  if (f === 'ai') return 'text-ai';
  return 'text-foreground/70';
}

export function PositionsToolbar(): ReactElement {
  const d = useDerived();
  const order = useStore((s) => s.order);
  const addedIds = useStore((s) => s.pipeline.addedIds);
  const filter = useStore((s) => s.ui.filter);
  const search = useStore((s) => s.ui.search);
  const hasAi = !!order.ai;
  const counts = filterCounts(rowsFor(order, d, addedIds), hasAi);
  // «Не проверены ИИ» — только если анализ был и часть позиций он не видел
  const filters = FILTERS.filter((f) => f.id !== 'unchecked' || (hasAi && counts.unchecked > 0) || filter === 'unchecked');
  const onFilter = (v: string) => v && setFilter(v as TableFilter);
  // уже 1280 px поле поиска узкое — подсказка короче, чтобы не обрывалась (на телефоне шрифт поля крупнее)
  const wide = useMediaQuery('(min-width: 1280px)');
  const phone = useMediaQuery('(max-width: 767px)');
  const hint = wide ? 'Найти по обозначению или файлу' : phone ? 'Найти позицию' : 'Обозначение или файл';
  return (
    <div className="flex w-full min-w-0 items-center gap-2">
      <InputGroup className="h-8 w-72 shrink bg-card shadow-xs max-xl:w-56 max-md:w-auto max-md:flex-1 pointer-coarse:h-9 dark:bg-input/20">
        <InputGroupAddon>
          <Search aria-hidden />
        </InputGroupAddon>
        <InputGroupInput
          id={SEARCH_ID}
          type="search"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Escape' && search) {
              e.preventDefault();
              e.stopPropagation();
              setSearch('');
            }
          }}
          placeholder={hint}
          aria-label="Поиск позиций"
          autoComplete="off"
          className="[&::-webkit-search-cancel-button]:hidden"
        />
        <InputGroupAddon align="inline-end">
          {search ? (
            <InputGroupButton size="icon-xs" aria-label="Очистить поиск" title="Очистить (Esc)" onClick={() => setSearch('')}>
              <X />
            </InputGroupButton>
          ) : (
            <Kbd className="max-md:hidden">/</Kbd>
          )}
        </InputGroupAddon>
      </InputGroup>

      <ToggleGroup
        type="single"
        spacing={0.5}
        value={filter}
        onValueChange={onFilter}
        aria-label="Фильтр позиций"
        className="rounded-lg bg-muted p-0.5 ring-1 ring-foreground/[0.04] ring-inset max-xl:hidden dark:bg-input/20"
      >
        {filters.map((f) => (
          <ToggleGroupItem key={f.id} value={f.id} className={SEGMENT}>
            {f.label}
            <span className={cn('text-[11px] font-semibold tabular-nums', countTone(f.id, counts[f.id]))}>{counts[f.id]}</span>
          </ToggleGroupItem>
        ))}
      </ToggleGroup>
      {/* узкий экран: фильтры — списком */}
      <Select value={filter} onValueChange={onFilter}>
        <SelectTrigger size="sm" aria-label="Фильтр позиций" className="shrink-0 pointer-coarse:data-[size=sm]:h-9 xl:hidden">
          <ListFilter aria-hidden className="text-muted-foreground" />
          <span className="text-muted-foreground max-sm:hidden">Показать:</span>
          <SelectValue />
        </SelectTrigger>
        <SelectContent position="popper" align="start">
          {filters.map((f) => (
            <SelectItem key={f.id} value={f.id}>
              {f.label} · {counts[f.id]}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>

      <div className="flex-1 max-md:hidden" />
      <div className="max-md:hidden">
        <ColumnsMenu />
      </div>
      <Button
        variant="ghost"
        size="sm"
        onClick={() => openDialog({ kind: 'manual' })}
        aria-label="Деталь без чертежа"
        title="Деталь без чертежа"
        className="shrink-0 text-muted-foreground hover:text-foreground pointer-coarse:h-9"
      >
        <Plus />
        {/* шесть фильтров (с «Не проверены ИИ») на 1280–1535 — без подписи, чтобы поиску осталось место */}
        <span className={filters.length > 5 ? 'max-2xl:hidden' : 'max-lg:hidden'}>Деталь без чертежа</span>
      </Button>
    </div>
  );
}
