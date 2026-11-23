// Вкладка «Цены mc.ru» (ui-spec §2.12): цена каждой группы, источник, когда получена, ссылка на mc.ru;
// в раскрытой строке — все форматы листа с металлом группы (выбор — тот же, что «Лист» на вкладке «Металл и раскрой»).
import { Fragment, useState, type ReactElement } from 'react';
import { Coins } from 'lucide-react';
import { cn } from '@/lib/utils.ts';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert.tsx';
import { Button } from '@/components/ui/button.tsx';
import { Empty, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from '@/components/ui/empty.tsx';
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group.tsx';
import { Spinner } from '@/components/ui/spinner.tsx';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table.tsx';
import { ChevronRight, ExternalLink, Info, RefreshCw, TriangleAlert } from '@/components/common/icons.ts';
import { AUTO } from '@/components/metal/GroupCard.tsx';
import { useNow, usePriceRefresh } from '@/components/shell/StageList.tsx';
import { fmtSheet, type GroupResult, type PriceBook, type SheetOption } from '@/core/pricing.ts';
import { ago, date, dateDay, dateShort, hhmm, n2, pct, rub0, thick } from '@/format.ts';
import { mcUrl } from '@/mcUrl.ts';
import { pairAge, pairFetchedAt } from '@/prices.ts';
import { setSheetChoice } from '@/store/actions.ts';
import { useDerived } from '@/store/derived.tsx';
import { refreshPrices } from '@/store/pipelineActions.ts';
import { useStore } from '@/store/store.ts';
import { SourceBadge } from './SourceBadge.tsx';

const num = 'text-right tabular-nums whitespace-nowrap';

/** «2 ч назад · 16.10 14:05» (свежая — зелёная точка, точное время уже 1024 px — в подсказке); старше допустимого — «16.10, 3 дн. назад» со значком */
function Fetched({ book, g, maxAge, now }: { book: PriceBook; g: GroupResult; maxAge: number; now: number }): ReactElement {
  const at = pairFetchedAt(book, g.material.id, g.t);
  if (!at) return <span className="text-muted-foreground">—</span>;
  if (pairAge(book, g.material.id, g.t, now) > maxAge) {
    return (
      <span className="inline-flex items-center gap-1.5 text-warn" title={`Старше ${maxAge} ч`}>
        <TriangleAlert aria-hidden className="size-3.5" />
        {dateDay(at).slice(0, 5)}, {ago(at, now)}
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1.5" title={dateShort(at)}>
      <span aria-hidden className="size-1.5 shrink-0 rounded-full bg-ok" />
      {ago(at, now)}
      {/* точное время — с 1024 px; уже — в подсказке */}
      <span className="text-muted-foreground max-lg:hidden">· {dateShort(at)}</span>
    </span>
  );
}

interface OptionRowProps {
  groupKey: string;
  id: string;
  value: string;
  label: string;
  o: SheetOption;
  chosen: boolean;
}

function OptionRow({ groupKey, id, value, label, o, chosen }: OptionRowProps): ReactElement {
  const split = Object.keys(o.splits).length;
  return (
    // вся строка выбирает формат (как щелчок по кружку); клавиатура — стрелками внутри группы
    <TableRow data-state={chosen ? 'selected' : undefined} className="cursor-pointer" onClick={() => setSheetChoice(groupKey, value === AUTO ? null : value)}>
      <TableCell className="pl-3">
        <label htmlFor={id} className="flex cursor-pointer items-center gap-2.5" onClick={(e) => e.stopPropagation()}>
          <RadioGroupItem id={id} value={value} />
          <span className={cn('tabular-nums', chosen && 'font-medium')}>{label}</span>
        </label>
      </TableCell>
      <TableCell className={num}>{n2(o.offer.pricePerKg)}</TableCell>
      <TableCell className={cn(num, 'font-medium')}>{rub0(o.materialCost)}</TableCell>
      <TableCell className={num}>{o.offer.coil ? `${n2(o.sheetsCharged)} м` : n2(o.sheetsCharged)}</TableCell>
      <TableCell className={num}>{pct(o.nest.utilization)}</TableCell>
      <TableCell className={cn(num, 'pr-3', split ? 'text-warn' : 'text-muted-foreground')}>{split ? `${split} поз.` : '—'}</TableCell>
    </TableRow>
  );
}

function Options({ g }: { g: GroupResult }): ReactElement {
  const choice = useStore((s) => s.order.sheetChoice[g.key]);
  const value = choice ?? AUTO;
  const auto = fmtSheet(g.auto.offer.w, g.auto.offer.l);
  return (
    <div className="flex flex-col gap-2">
      <p className="text-xs text-muted-foreground">Форматы листа с металлом группы — выбор тот же, что «Лист» на вкладке «Металл и раскрой»</p>
      <RadioGroup
        value={value}
        onValueChange={(v) => setSheetChoice(g.key, v === AUTO ? null : v)}
        aria-label={`Лист для «${g.material.label} ${thick(g.t)}»`}
        className="block"
      >
        <div className="surface-card overflow-hidden">
          <Table className="text-[13px]">
            <TableHeader>
              <TableRow className="hover:bg-transparent">
                <TableHead className="pl-3">Формат</TableHead>
                <TableHead className="text-right">₽/кг</TableHead>
                <TableHead className="text-right">Металл группы</TableHead>
                <TableHead className="text-right">Листов (рулон — м)</TableHead>
                <TableHead className="text-right">Заполнение</TableHead>
                <TableHead className="pr-3 text-right">Не влезают</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              <OptionRow groupKey={g.key} id={`${g.key}-auto`} value={AUTO} label={`Авто (${auto})`} o={g.auto} chosen={value === AUTO} />
              {g.options.map((o) => {
                const k = fmtSheet(o.offer.w, o.offer.l);
                return (
                  <OptionRow
                    key={k}
                    groupKey={g.key}
                    id={`${g.key}-${k}`}
                    value={k}
                    label={o.offer.rule ? `${k} · по правилу` : k}
                    o={o}
                    chosen={value === k}
                  />
                );
              })}
            </TableBody>
          </Table>
        </div>
      </RadioGroup>
    </div>
  );
}

function RefreshButton(): ReactElement {
  const r = usePriceRefresh();
  return (
    <div className="flex flex-wrap items-center justify-end gap-x-3 gap-y-1">
      {r.busy && <span className="text-xs text-muted-foreground tabular-nums">{r.busy}</span>}
      {r.note && <span className="text-xs text-muted-foreground">{r.note}</span>}
      <Button variant="outline" disabled={r.disabled} onClick={() => void refreshPrices()}>
        {r.busy ? <Spinner data-icon="inline-start" /> : <RefreshCw data-icon="inline-start" />}
        Обновить цены заказа
      </Button>
    </div>
  );
}

function IssueAlert(): ReactElement | null {
  const issue = useStore((s) => s.prices.issue);
  const blockedUntil = useStore((s) => s.prices.blockedUntil);
  const now = useNow(!!blockedUntil, 30_000);
  const r = usePriceRefresh();
  if (!issue) return null;
  const blocked = !!blockedUntil && blockedUntil > now;
  const antiBot = /не робот|check-human/i.test([issue.reason, ...issue.errors].join(' '));
  const text =
    antiBot && blockedUntil
      ? `mc.ru попросил проверку «я не робот» — обновление остановлено, полученные цены сохранены.${blocked ? ` Можно повторить в ${hhmm(blockedUntil)}.` : ''}`
      : issue.reason;
  const errors = issue.errors.filter((e) => e !== issue.reason).slice(0, 3);
  return (
    <Alert className="animate-fade-up border-warn/40 bg-warn-soft">
      <TriangleAlert className="text-warn" />
      <AlertTitle>{/част/i.test(issue.reason) ? 'Цены mc.ru обновлены не все' : 'Цены mc.ru не обновлены'}</AlertTitle>
      <AlertDescription className="text-foreground/80">
        <p>{text}</p>
        {errors.length > 0 && (
          <ul className="mt-1 list-disc pl-4 text-xs text-muted-foreground">
            {errors.map((e, i) => (
              <li key={i}>{e}</li>
            ))}
          </ul>
        )}
        {!r.disabled && (
          <Button variant="outline" size="sm" className="mt-2.5" onClick={() => void refreshPrices()}>
            <RefreshCw data-icon="inline-start" />
            Повторить
          </Button>
        )}
      </AlertDescription>
    </Alert>
  );
}

export function PricesTab(): ReactElement {
  const { res } = useDerived();
  const book = useStore((s) => s.prices.book);
  const live = useStore((s) => s.prices.live);
  const loaded = useStore((s) => s.prices.loaded);
  const maxAge = useStore((s) => s.settings.priceMaxAgeHours ?? 24);
  const [open, setOpen] = useState<ReadonlySet<string>>(() => new Set());
  const now = useNow(true, 60_000);
  const toggle = (key: string) =>
    setOpen((cur) => {
      const next = new Set(cur);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });

  return (
    <div className="flex animate-fade-up flex-col gap-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 className="text-base font-semibold tracking-tight">Цены металла · mc.ru · {book.region}</h2>
          <p className="mt-0.5 text-xs text-muted-foreground">
            справочник от {date(book.updatedAt)} · обновляются перед расчётом, если старше {maxAge} ч
          </p>
        </div>
        <RefreshButton />
      </div>

      {loaded && !live && (
        <Alert className="bg-surface">
          <Info />
          <AlertDescription>Статическая версия: цены из снимка от {dateDay(book.updatedAt)}, обновление недоступно</AlertDescription>
        </Alert>
      )}
      <IssueAlert />

      {res.groups.length ? (
        <div role="region" aria-label="Цены групп металла" className="surface-card overflow-hidden">
          <Table className="text-[13px]">
            <TableHeader>
              <TableRow className="hover:bg-transparent">
                <TableHead className="pl-4">Материал · толщина</TableHead>
                <TableHead className="max-sm:hidden">Лист в расчёте</TableHead>
                <TableHead className="text-right">₽/кг</TableHead>
                <TableHead className="max-sm:hidden">Источник</TableHead>
                <TableHead className="max-sm:hidden">Получено</TableHead>
                <TableHead className="pr-4 text-right">
                  <span className="sr-only">Ссылка</span>
                </TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {res.groups.map((g) => {
                const c = g.chosen;
                const isOpen = open.has(g.key);
                const panel = `prices-${g.key}`;
                return (
                  <Fragment key={g.key}>
                    <TableRow data-group={g.key} className={cn(isOpen && 'border-b-0 bg-surface hover:bg-surface')}>
                      <TableCell className="py-2 pl-2 whitespace-normal">
                        <Button
                          variant="ghost"
                          size="sm"
                          aria-expanded={isOpen}
                          aria-controls={panel}
                          onClick={() => toggle(g.key)}
                          className="h-auto min-h-7 gap-2 py-1 pr-2 pl-1.5 text-left font-normal whitespace-normal"
                        >
                          <ChevronRight
                            aria-hidden
                            className={cn('text-muted-foreground transition-transform duration-200 ease-out-soft', isOpen && 'rotate-90')}
                          />
                          <span>
                            <span className="font-medium">{g.material.label}</span>
                            <span className="whitespace-nowrap text-muted-foreground tabular-nums"> · {thick(g.t)}</span>
                          </span>
                        </Button>
                        {/* телефон: лист, источник и когда получена — второй строкой */}
                        <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 pl-8 text-xs text-muted-foreground tabular-nums sm:hidden">
                          <span>
                            {fmtSheet(c.offer.w, c.offer.l)} · {g.autoChosen ? 'авто' : 'вручную'}
                          </span>
                          <SourceBadge source={c.offer.source} />
                          <Fetched book={book} g={g} maxAge={maxAge} now={now} />
                        </div>
                      </TableCell>
                      <TableCell className="tabular-nums max-sm:hidden">
                        {fmtSheet(c.offer.w, c.offer.l)} <span className="text-muted-foreground">· {g.autoChosen ? 'авто' : 'вручную'}</span>
                      </TableCell>
                      <TableCell className={cn(num, 'font-semibold')}>{n2(c.offer.pricePerKg)}</TableCell>
                      <TableCell className="max-sm:hidden">
                        <SourceBadge source={c.offer.source} />
                      </TableCell>
                      <TableCell className="whitespace-nowrap tabular-nums max-sm:hidden">
                        <Fetched book={book} g={g} maxAge={maxAge} now={now} />
                      </TableCell>
                      <TableCell className="pr-3 text-right">
                        <a
                          href={mcUrl(g.material.mc.category, g.t)}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1 rounded-md px-1.5 py-1 text-xs whitespace-nowrap text-muted-foreground transition-colors hover:bg-foreground/[0.05] hover:text-foreground focus-ring max-sm:size-9 max-sm:justify-center max-sm:p-0"
                        >
                          {/* телефон: только значок — место под название группы */}
                          <span className="max-sm:hidden">mc.ru</span>
                          <ExternalLink aria-hidden className="size-3 max-sm:size-4" />
                          <span className="sr-only">
                            <span className="sm:hidden">mc.ru</span>: {g.material.label} {thick(g.t)} (откроется сайт)
                          </span>
                        </a>
                      </TableCell>
                    </TableRow>
                    {isOpen && (
                      <TableRow id={panel} className="bg-surface hover:bg-surface">
                        <TableCell colSpan={6} className="animate-fade-up px-4 pt-1 pb-4 whitespace-normal">
                          <Options g={g} />
                        </TableCell>
                      </TableRow>
                    )}
                  </Fragment>
                );
              })}
            </TableBody>
          </Table>
        </div>
      ) : (
        <Empty className="surface-card min-h-56 border-0 bg-dots">
          <EmptyHeader>
            <EmptyMedia variant="icon" className="bg-card shadow-xs ring-1 ring-foreground/8">
              <Coins />
            </EmptyMedia>
            <EmptyTitle>Нет позиций в расчёте</EmptyTitle>
            <EmptyDescription>Цен пока нечего показать — включите позиции или добавьте чертежи.</EmptyDescription>
          </EmptyHeader>
        </Empty>
      )}

      {res.groups.length > 0 && (
        <ul aria-label="Источник цены" className="flex flex-wrap items-center gap-x-5 gap-y-2 text-xs text-muted-foreground">
          <li className="inline-flex items-center gap-1.5">
            <SourceBadge source="mc" />
            склад СПб, «от 1 т», медиана по формату
          </li>
          <li className="inline-flex items-center gap-1.5">
            <SourceBadge source="estimate" />
            нужной толщины нет на mc.ru, взята ближайшая
          </li>
          <li className="inline-flex items-center gap-1.5">
            <SourceBadge source="manual" />
            ваша цена ₽/кг
          </li>
        </ul>
      )}
    </div>
  );
}
