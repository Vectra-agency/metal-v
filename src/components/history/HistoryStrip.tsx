// Полоса «История» на экране результата: сохранён ли заказ в общей истории, изменён ли после сохранения,
// счёт цеха (факт против нашего расчёта) и сколько деталей уже встречались в прошлых заказах.
// Второстепенная информация — тонкая строка легче карточек итога и ИИ; не сохранён — пунктирная рамка.
// Телефон: статус и «Сохранить» — первой строкой, счёт и повторы — второй, остальные действия — в меню «⋯».
import { useMemo, type ReactElement } from 'react';
import { ReceiptText } from 'lucide-react';
import { Button } from '@/components/ui/button.tsx';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from '@/components/ui/dropdown-menu.tsx';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip.tsx';
import { CircleCheck, Ellipsis, History, Loader2 } from '@/components/common/icons.ts';
import { Money } from '@/components/common/Money.tsx';
import { cn } from '@/lib/utils.ts';
import { bestSame } from '@/core/history.ts';
import { dateShort, plural } from '@/format.ts';
import { historyHash } from '@/history/build.ts';
import { invoiceDocument } from '@/history/invoicePdf.ts';
import { useDerived } from '@/store/derived.tsx';
import { editInvoice, invoiceForCurrent, openHistory, saveToHistory } from '@/store/historyActions.ts';
import { useStore } from '@/store/store.ts';
import { DiffBadge, invoiceTitle, supplierName } from './shared.tsx';

const SAVE_HINT = 'сохраните: его увидят коллеги, а когда придёт счёт цеха, расчёт сверится с фактом';

export function HistoryStrip(): ReactElement | null {
  const order = useStore((s) => s.order);
  const live = useStore((s) => s.prices.live);
  const available = useStore((s) => s.history.available);
  const busy = useStore((s) => s.history.busy);
  const matches = useStore((s) => s.history.matches);
  const d = useDerived();
  const ref = order.history;
  const changed = useMemo(() => !!ref && historyHash(order, d.positions) !== ref.hash, [order, d.positions, ref]);
  const docInvoice = useMemo(() => invoiceDocument(order.documents), [order.documents]);
  const repeated = useMemo(() => d.positions.filter((p) => !p.disabled && bestSame(matches[p.id])), [d.positions, matches]);
  if (!live || available === false) return null; // статическая версия без сервера — истории нет

  const inv = ref?.invoice;
  const saving = !!busy;
  const synced = !!ref && !changed; // сохранён и с тех пор не менялся
  // счёт: найден в файлах заказа — внести его; иначе выбрать файл (или заменить уже внесённый)
  const fromDocs = docInvoice && !inv ? docInvoice : null;
  const invoiceLabel = fromDocs ? `Внести счёт ${invoiceTitle(fromDocs.inv)}` : inv ? 'Заменить счёт…' : 'Внести счёт цеха…';
  const addInvoice = () => void (fromDocs ? invoiceForCurrent(fromDocs) : invoiceForCurrent());
  const saveAsNew = () => void saveToHistory({ asNew: true });

  return (
    <section
      aria-label="История заказов"
      className={cn(
        'no-print flex min-h-12 flex-wrap items-center gap-x-3 gap-y-1.5 rounded-xl border py-2 pr-2 pl-3 text-[13px]',
        ref ? 'border-border/80 bg-card/50' : 'border-dashed border-foreground/15',
        !inv && 'xl:flex-nowrap', // со счётом цеха строка длинная — пусть переносится
      )}
    >
      <span
        aria-hidden
        className={cn('grid size-7 shrink-0 place-items-center rounded-full', synced ? 'bg-ok-soft text-ok' : 'bg-surface text-muted-foreground ring-1 ring-foreground/6')}
      >
        {synced ? <CircleCheck className="size-4" /> : <History className="size-4" />}
      </span>

      {/* одной строкой: длинное пояснение сжимается первым (целиком — во всплывающей подсказке); уже 1280 px статус
          занимает остаток строки рядом со значком (на телефоне переносится), «Сохранить» остаётся в первой строке */}
      {!ref ? (
        <span className="min-w-0 max-xl:flex-1 sm:truncate" title={`Заказ не в истории — ${SAVE_HINT}`}>
          <span className="font-medium">Заказ не в истории</span>
          <span className="text-muted-foreground max-md:hidden"> — {SAVE_HINT}</span>
        </span>
      ) : (
        <span className="min-w-0 max-xl:flex-1 sm:truncate xl:shrink-0">
          <span className="font-medium">В истории</span>
          <span className="text-muted-foreground tabular-nums"> · {dateShort(ref.savedAt)}</span>
          {changed && <span className="text-warn"> · изменён после сохранения</span>}
        </span>
      )}

      {(inv || repeated.length > 0) && (
        <div
          className={cn(
            'order-last flex min-w-0 basis-full flex-wrap items-center gap-x-4 gap-y-1 pl-10 sm:order-0 sm:shrink-0 sm:basis-auto sm:pl-0',
            ref && 'xl:shrink', // сохранён: короткий статус не сжимается — уступает ссылка о повторах
          )}
        >
          {inv && (
            <span className="flex flex-wrap items-center gap-x-1.5">
              <ReceiptText aria-hidden className="size-3.5 shrink-0 text-muted-foreground" />
              <span className="text-muted-foreground">
                Счёт {invoiceTitle(inv)}
                {inv.supplier ? ` · ${supplierName(inv.supplier)}` : ''}:
              </span>
              {inv.fact ? (
                <>
                  <Money value={inv.fact} className="font-medium" />
                  <span className="text-muted-foreground">· расчёт</span>
                  <Money value={inv.calc ?? null} />
                  <DiffBadge calc={inv.calc} fact={inv.fact} />
                </>
              ) : (
                <span className="text-warn">строки не отнесены к деталям</span>
              )}
            </span>
          )}
          {repeated.length > 0 && (
            <Tooltip>
              <TooltipTrigger asChild>
                {/* не хватает места — сжимается эта ссылка (список — в подсказке), а не статус */}
                <span
                  tabIndex={0}
                  className="inline-flex max-w-full min-w-0 cursor-default items-center gap-1 rounded-md text-muted-foreground transition-colors hover:text-foreground focus-ring"
                >
                  <History aria-hidden className="size-3.5 shrink-0" />
                  <span className="truncate underline decoration-foreground/30 decoration-dotted underline-offset-[3px]">
                    {repeated.length} {plural(repeated.length, 'деталь', 'детали', 'деталей')} уже {plural(repeated.length, 'была', 'были', 'были')} в прошлых заказах
                  </span>
                </span>
              </TooltipTrigger>
              <TooltipContent className="max-w-80">
                {repeated
                  .slice(0, 8)
                  .map((p) => p.name)
                  .join(', ')}
                {repeated.length > 8 ? ` и ещё ${repeated.length - 8}` : ''}. Прошлые цены — в строке позиции (значок ↺) и в её карточке.
              </TooltipContent>
            </Tooltip>
          )}
        </div>
      )}

      <div className="ml-auto flex shrink-0 items-center gap-1.5">
        {(!ref || changed) && (
          <Button size="sm" onClick={() => void saveToHistory()} disabled={saving} title={ref ? 'Перезаписать сохранённый заказ (счёт цеха остаётся)' : undefined}>
            {saving && <Loader2 className="animate-spin" data-icon="inline-start" />}
            {/* на телефоне видно «Сохранить» / «Обновить», диктор слышит целиком */}
            {!ref ? 'Сохранить' : 'Обновить'}
            <span className="max-sm:sr-only">{!ref ? ' в историю' : ' в истории'}</span>
          </Button>
        )}
        {ref && changed && (
          <Button size="sm" variant="outline" onClick={saveAsNew} disabled={saving} title="Повторный заказ: прежний остаётся в истории как был, этот — отдельной записью без счёта" className="max-sm:hidden">
            Сохранить как новый
          </Button>
        )}
        <Button
          size="sm"
          variant={fromDocs || (synced && !inv) ? 'outline' : 'ghost'}
          disabled={saving}
          onClick={addInvoice}
          title={fromDocs ? `Счёт найден в файлах заказа: ${fromDocs.doc.fileName}` : undefined}
          className="max-sm:hidden"
        >
          <ReceiptText data-icon="inline-start" />
          {invoiceLabel}
        </Button>
        {inv && ref && (
          <Button size="sm" variant="ghost" onClick={() => void editInvoice(ref.id)} className="max-sm:hidden">
            Сверка по строкам
          </Button>
        )}
        <Button size="sm" variant="ghost" onClick={() => openHistory()} className="text-muted-foreground max-sm:hidden">
          Вся история
        </Button>
        {/* телефон: остальные действия — в меню */}
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button size="icon-sm" variant="ghost" aria-label="Другие действия с историей" className="sm:hidden">
              <Ellipsis />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-auto min-w-56">
            {ref && changed && (
              <DropdownMenuItem disabled={saving} onSelect={saveAsNew}>
                Сохранить как новый
              </DropdownMenuItem>
            )}
            <DropdownMenuItem disabled={saving} onSelect={addInvoice}>
              <ReceiptText />
              {invoiceLabel}
            </DropdownMenuItem>
            {inv && ref && <DropdownMenuItem onSelect={() => void editInvoice(ref.id)}>Сверка по строкам</DropdownMenuItem>}
            <DropdownMenuSeparator />
            <DropdownMenuItem onSelect={() => openHistory()}>
              <History />
              Вся история
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
    </section>
  );
}
