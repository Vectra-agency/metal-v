// «История» → «Заказы»: поиск по истории, строки заказов (счёт цеха и его сверка, открыть, удалить),
// загрузка, ошибка с «Повторить», пустая история и «ничего не нашлось».
import { useMemo, useRef, useState, type ReactElement } from 'react';
import { FileCheck, FileClock, SearchX, Upload } from 'lucide-react';
import { cn } from '@/lib/utils.ts';
import { Badge } from '@/components/ui/badge.tsx';
import { Button } from '@/components/ui/button.tsx';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from '@/components/ui/dropdown-menu.tsx';
import { Empty, EmptyContent, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from '@/components/ui/empty.tsx';
import { Input } from '@/components/ui/input.tsx';
import { Skeleton } from '@/components/ui/skeleton.tsx';
import { Ellipsis, History, Search, TriangleAlert, X } from '@/components/common/icons.ts';
import { Money } from '@/components/common/Money.tsx';
import type { HistorySummary } from '@/core/history.ts';
import { dateDay, n0, NBSP, plural } from '@/format.ts';
import { listHistory } from '@/history/api.ts';
import { editInvoice, importHistoryFile, invoiceForHistory, openFromHistory, removeFromHistory } from '@/store/historyActions.ts';
import { useStore } from '@/store/store.ts';
import { LoadError, useLoad } from './load.tsx';
import { DiffBadge, invoiceTitle, supplierName } from './shared.tsx';

/** id поиска: панель ставит в него фокус при открытии и не держит Esc, пока он пуст */
export const SEARCH_ID = 'hist-search';
const norm = (s: string) => s.toLowerCase().replace(/ё/g, 'е');

/** Счёт цеха в строке заказа: есть ли, сходится ли с расчётом. На широком экране — одной строкой (номер и цех
 *  обрезаются первыми, суммы и отклонение видны всегда), на телефоне — с переносом */
function InvoiceStatus({ inv }: { inv: HistorySummary['invoice'] }): ReactElement {
  if (!inv)
    return (
      <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
        <FileClock aria-hidden className="size-3.5 shrink-0" />
        Счёта цеха нет
      </p>
    );
  const what = `Счёт ${invoiceTitle(inv)}${inv.supplier ? ` · ${supplierName(inv.supplier)}` : ''}`;
  const matched = inv.fact > 0;
  // на телефоне — обычный текст (block): значок в начале строки, перенос по словам; суммы не разрываются
  const icon = 'size-3.5 shrink-0 max-sm:me-1.5 max-sm:inline max-sm:align-[-3px]';
  return (
    <p className="flex min-w-0 items-center gap-1.5 text-xs max-sm:block max-sm:leading-5">
      {matched ? <FileCheck aria-hidden className={cn(icon, 'text-ok')} /> : <TriangleAlert aria-hidden className={cn(icon, 'text-warn')} />}
      <span className="min-w-0 truncate text-muted-foreground max-sm:whitespace-normal" title={what}>
        {what}:
      </span>{' '}
      {matched ? (
        <>
          <span className="shrink-0 whitespace-nowrap">
            <Money value={inv.fact} className="font-medium" />
            <span className="text-muted-foreground"> · расчёт </span>
            <Money value={inv.calc} />
          </span>{' '}
          <DiffBadge calc={inv.calc} fact={inv.fact} className="shrink-0" />
        </>
      ) : (
        <span className="shrink-0 font-medium text-warn">строки не отнесены к деталям</span>
      )}
    </p>
  );
}

function OrderActions({ o, current }: { o: HistorySummary; current: boolean }): ReactElement {
  const inv = o.invoice;
  return (
    <div className="flex items-center gap-1.5">
      {inv ? (
        <Button type="button" size="sm" variant="outline" onClick={() => void editInvoice(o.id)} title="Строки счёта и к каким деталям они относятся" className="pointer-coarse:h-9">
          Сверка
        </Button>
      ) : (
        <Button type="button" size="sm" variant="outline" onClick={() => void invoiceForHistory(o.id)} title="Счёт цеха из PDF" className="pointer-coarse:h-9">
          Внести счёт…
        </Button>
      )}
      <Button
        type="button"
        size="sm"
        variant="outline"
        disabled={current}
        onClick={() => void openFromHistory(o.id)}
        title={current ? 'Этот заказ уже открыт' : 'Открыть вместо текущего (можно вернуть)'}
        className="pointer-coarse:h-9"
      >
        Открыть
      </Button>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button type="button" size="icon-sm" variant="ghost" aria-label={`Ещё: ${o.title || 'заказ'}`} className="text-muted-foreground pointer-coarse:size-9">
            <Ellipsis />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          <DropdownMenuItem onSelect={() => void invoiceForHistory(o.id)}>{inv ? 'Заменить счёт из PDF…' : 'Внести счёт из PDF…'}</DropdownMenuItem>
          <DropdownMenuSeparator />
          <DropdownMenuItem variant="destructive" onSelect={() => void removeFromHistory(o.id)}>
            Удалить из истории
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    </div>
  );
}

/** Строка заказа: слева название, сведения и счёт; справа себестоимость и действия (на телефоне — внизу одной строкой) */
function OrderRow({ o, current }: { o: HistorySummary; current: boolean }): ReactElement {
  const cost = (
    <>
      <Money value={o.cost} className="text-[15px] font-semibold" />
      <div className="text-xs text-muted-foreground">себестоимость</div>
    </>
  );
  return (
    <li
      className={cn(
        'relative grid gap-x-6 gap-y-2.5 px-4 py-3.5 transition-colors hover:bg-muted/30 sm:grid-cols-[minmax(0,1fr)_auto]',
        current && 'bg-ring/[0.04] hover:bg-ring/[0.07]',
      )}
    >
      {/* открытый сейчас заказ — полоса слева, как выбранная строка */}
      {current && <span aria-hidden className="absolute inset-y-0 left-0 w-[3px] bg-ring" />}
      <div className="flex min-w-0 flex-col gap-1.5">
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
          <span className="leading-snug font-semibold text-pretty">{o.title || 'Без названия'}</span>
          {current && <Badge variant="secondary">открыт сейчас</Badge>}
        </div>
        <div className="flex flex-wrap items-center gap-x-1.5 gap-y-1 text-xs text-muted-foreground">
          <span>Сохранён {dateDay(o.updatedAt)}</span>
          <span aria-hidden>·</span>
          <span className="tabular-nums">
            {o.parts} {plural(o.parts, 'деталь', 'детали', 'деталей')}, {n0(o.pieces)}
            {NBSP}шт
          </span>
          {o.groups.length > 0 && <span aria-hidden>·</span>}
          {o.groups.slice(0, 4).map((g) => (
            <span key={g} className="rounded-[5px] bg-surface px-1.5 py-px text-[11px] text-foreground/75 ring-1 ring-foreground/6 ring-inset">
              {g}
            </span>
          ))}
          {o.groups.length > 4 && <span>и ещё {o.groups.length - 4}</span>}
        </div>
      </div>
      <div className="text-right max-sm:hidden">{cost}</div>
      <div className="flex min-w-0 items-center">
        <InvoiceStatus inv={o.invoice} />
      </div>
      <div className="flex items-center justify-between gap-3">
        <div className="sm:hidden">{cost}</div>
        <OrderActions o={o} current={current} />
      </div>
    </li>
  );
}

function OrdersSkeleton(): ReactElement {
  return (
    <div className="surface-card divide-y" aria-busy="true" aria-label="Загрузка">
      {[0, 1, 2].map((i) => (
        <div key={i} className="flex items-start gap-4 px-4 py-4">
          <div className="flex flex-1 flex-col gap-2">
            <Skeleton className="h-4 w-3/5" />
            <Skeleton className="h-3 w-2/5" />
            <Skeleton className="mt-2 h-3.5 w-1/2" />
          </div>
          <div className="flex flex-col items-end gap-2">
            <Skeleton className="h-4 w-20" />
            <Skeleton className="h-3 w-16" />
          </div>
        </div>
      ))}
    </div>
  );
}

function EmptyHistory(): ReactElement {
  return (
    <Empty className="relative overflow-hidden border border-dashed py-14">
      <div aria-hidden className="pointer-events-none absolute inset-0 bg-blueprint" />
      <EmptyHeader className="relative">
        <EmptyMedia variant="icon" className="size-10 rounded-xl bg-card shadow-xs ring-1 ring-foreground/8">
          <History className="size-5" />
        </EmptyMedia>
        <EmptyTitle className="text-base">В истории пока пусто</EmptyTitle>
        <EmptyDescription>
          Сохраните расчёт кнопкой «Сохранить в историю» на экране результата, а когда придёт счёт цеха — внесите его.
        </EmptyDescription>
      </EmptyHeader>
      <EmptyContent className="relative">
        <Button type="button" variant="outline" size="sm" onClick={() => void importHistoryFile()}>
          <Upload data-icon="inline-start" />
          Загрузить из файла…
        </Button>
      </EmptyContent>
    </Empty>
  );
}

export function OrdersTab({ active }: { active: boolean }): ReactElement {
  const [st, retry] = useLoad(active, listHistory);
  const currentId = useStore((s) => s.order.history?.id);
  const [q, setQ] = useState('');
  const inputRef = useRef<HTMLInputElement>(null);
  const list = st.state === 'ready' ? st.data : [];
  const query = q.trim();
  const shown = useMemo(() => {
    const w = norm(query);
    if (!w) return list;
    return list.filter((o) => norm([o.title, ...o.names, ...o.groups, o.invoice?.number ?? '', o.invoice?.supplier ?? ''].join(' ')).includes(w));
  }, [list, query]);
  const reset = () => {
    setQ('');
    inputRef.current?.focus();
  };
  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-center gap-3">
        <div className="relative min-w-0 flex-1">
          <Search aria-hidden className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            ref={inputRef}
            id={SEARCH_ID}
            value={q}
            onChange={(e) => setQ(e.target.value)}
            // Esc в поиске с текстом — очистить (панель не закрывается); в пустом — закрыть панель
            onKeyDown={(e) => e.key === 'Escape' && q && setQ('')}
            placeholder="Заказ, деталь, № счёта, цех"
            aria-label="Поиск по истории"
            autoComplete="off"
            className="pr-8 pl-8 pointer-coarse:h-9"
          />
          {q && (
            <Button type="button" variant="ghost" size="icon-xs" aria-label="Очистить поиск" onClick={reset} className="absolute top-1/2 right-1 -translate-y-1/2 text-muted-foreground">
              <X />
            </Button>
          )}
        </div>
        {st.state === 'ready' && list.length > 0 && (
          <span className="shrink-0 text-xs text-muted-foreground tabular-nums" aria-live="polite">
            {query ? `${shown.length} из ${list.length}` : `${list.length} ${plural(list.length, 'заказ', 'заказа', 'заказов')}`}
          </span>
        )}
      </div>
      {st.state === 'loading' && <OrdersSkeleton />}
      {st.state === 'error' && <LoadError message={st.message} retry={retry} />}
      {st.state === 'ready' &&
        (list.length === 0 ? (
          <EmptyHistory />
        ) : shown.length === 0 ? (
          <Empty className="py-12">
            <EmptyHeader>
              <EmptyMedia variant="icon">
                <SearchX />
              </EmptyMedia>
              <EmptyTitle>Ничего не нашлось по «{query}»</EmptyTitle>
              <EmptyDescription>Ищите по названию заказа, обозначению детали, номеру счёта или цеху.</EmptyDescription>
            </EmptyHeader>
            <EmptyContent>
              <Button type="button" variant="outline" size="sm" onClick={reset}>
                Сбросить поиск
              </Button>
            </EmptyContent>
          </Empty>
        ) : (
          <ul className="surface-card animate-fade-up divide-y overflow-clip">
            {shown.map((o) => (
              <OrderRow key={o.id} o={o} current={o.id === currentId} />
            ))}
          </ul>
        ))}
    </div>
  );
}
