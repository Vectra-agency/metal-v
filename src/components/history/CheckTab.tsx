// «История» → «Сверка со счетами»: насколько текущие расценки и цены mc.ru сходятся с фактом по всем внесённым
// счетам цехов (как scripts/check-invoices.ts, но по истории): показатели, точность по строкам, разбивки, строки.
import { useMemo, type ReactElement, type ReactNode } from 'react';
import { ArrowDownRight, ArrowUpRight, FileCheck, Info } from 'lucide-react';
import { cn } from '@/lib/utils.ts';
import { Button } from '@/components/ui/button.tsx';
import { Empty, EmptyContent, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from '@/components/ui/empty.tsx';
import { Skeleton } from '@/components/ui/skeleton.tsx';
import { TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table.tsx';
import { Money } from '@/components/common/Money.tsx';
import { lineCalc, type HistoryOrder } from '@/core/history.ts';
import { getMaterial } from '@/core/materials.ts';
import { n1, NBSP, pct1, plural, thick } from '@/format.ts';
import { useMediaQuery } from '@/hooks/useMediaQuery.ts';
import { invoicedOrders } from '@/history/api.ts';
import { recalcHistory } from '@/history/build.ts';
import { openSheet } from '@/store/actions.ts';
import { getState, useStore } from '@/store/store.ts';
import { LoadError, useLoad } from './load.tsx';
import { DiffBadge, diffPct, diffTone, invoiceTitle, TableCard, THEAD, TONE_FILL, TONE_LABEL, TONE_RANGE, type DiffTone } from './shared.tsx';

interface CheckLine {
  key: string;
  order: HistoryOrder;
  text: string;
  group: string; // «Ст3 2 мм»
  bends: boolean;
  fact: number;
  then: number;
  now: number;
}

function checkLines(orders: HistoryOrder[]): CheckLine[] {
  const { book } = getState().prices;
  const { settings } = getState();
  const out: CheckLine[] = [];
  for (const o of orders) {
    const now = recalcHistory(o, book, settings);
    for (const [i, l] of (o.invoice?.lines ?? []).entries()) {
      if (!l.partIds.length || !(l.sum > 0)) continue;
      const then = lineCalc(o, l);
      const cur = lineCalc(o, l, (p) => now.get(p.id) ?? null);
      if (then == null || cur == null) continue;
      const parts = l.partIds.map((id) => o.parts.find((p) => p.id === id)!).filter(Boolean);
      const groups = [...new Set(parts.map((p) => `${getMaterial(p.materialId).short} ${thick(p.thickness)}`))];
      out.push({
        key: `${o.id}|${i}`,
        order: o,
        text: l.text,
        group: groups.length === 1 ? groups[0] : `${groups[0]} и др.`,
        bends: parts.some((p) => p.bends > 0),
        fact: l.sum,
        then,
        now: cur,
      });
    }
  }
  return out;
}

const mae = (ls: CheckLine[], k: 'now' | 'then') => (ls.length ? (ls.reduce((a, l) => a + Math.abs(l[k] - l.fact) / l.fact, 0) / ls.length) * 100 : 0);
const TONES: readonly DiffTone[] = ['ok', 'warn', 'danger'];
const linesWord = (n: number) => plural(n, 'строка', 'строки', 'строк');

/** Плитка показателя: подпись, крупное число, пояснение */
function Kpi({ label, value, aside, sub }: { label: string; value: ReactNode; aside?: ReactNode; sub: ReactNode }): ReactElement {
  return (
    <div className="surface-card flex min-w-0 flex-col gap-1 p-4">
      <div className="text-xs font-medium text-muted-foreground">{label}</div>
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
        <span className="numeric-display text-2xl leading-tight font-semibold">{value}</span>
        {aside}
      </div>
      <div className="text-xs text-muted-foreground">{sub}</div>
    </div>
  );
}

/** Средняя ошибка сейчас против «при сохранении»: стрелка и цвет — стало точнее или хуже (в процентных пунктах) */
function ErrorTrend({ now, then }: { now: number; then: number }): ReactElement | null {
  const d = Math.round((now - then) * 10) / 10;
  if (d === 0) return null;
  const better = d < 0;
  return (
    <span
      className={cn('inline-flex h-5 items-center gap-0.5 rounded-md px-1.5 text-xs font-medium tabular-nums', better ? 'bg-ok-soft text-ok' : 'bg-warn-soft text-warn')}
      title={`Средняя ошибка сейчас ${pct1(now)}, при сохранении была ${pct1(then)}`}
    >
      {better ? <ArrowDownRight aria-hidden className="size-3.5" /> : <ArrowUpRight aria-hidden className="size-3.5" />}
      {better ? 'точнее' : 'хуже'} на {n1(Math.abs(d))}
      {NBSP}п.п.
    </span>
  );
}

/** Сколько строк счетов сходится с расчётом: тонкая полоса долей (сходится / заметно / неверно) и легенда с числами */
function AccuracyBar({ lines }: { lines: CheckLine[] }): ReactElement {
  const counts: Record<DiffTone, number> = { ok: 0, warn: 0, danger: 0 };
  for (const l of lines) {
    const d = diffPct(l.now, l.fact);
    if (d != null) counts[diffTone(d)]++;
  }
  const total = counts.ok + counts.warn + counts.danger;
  const summary = TONES.map((t) => `${TONE_LABEL[t].toLowerCase()} — ${counts[t]}`).join(', ');
  return (
    <div className="surface-card flex flex-col gap-3 p-4">
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <h3 className="text-sm font-semibold">Точность по строкам счетов</h3>
        <span className="text-xs text-muted-foreground tabular-nums">
          {counts.ok} из {total} {plural(total, 'строки', 'строк', 'строк')} в пределах 10{NBSP}%
        </span>
      </div>
      <div role="img" aria-label={`Строки счетов: ${summary}`} className="flex h-2 gap-0.5">
        {TONES.map((t) => counts[t] > 0 && <div key={t} className={cn('h-full min-w-1 rounded-full', TONE_FILL[t])} style={{ flexGrow: counts[t] }} />)}
      </div>
      <ul className="flex flex-wrap gap-x-5 gap-y-1 text-xs text-muted-foreground">
        {TONES.map((t) => (
          <li key={t} className="inline-flex items-center gap-1.5">
            <span aria-hidden className={cn('size-2 rounded-full', TONE_FILL[t])} />
            <span className="font-medium text-foreground">{TONE_LABEL[t]}</span>
            <span>{TONE_RANGE[t]}</span>
            <span className="min-w-5 rounded-[5px] bg-muted px-1 text-center font-medium text-foreground tabular-nums">{counts[t]}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

const HN = 'text-right'; // заголовок над числами

function Breakdown({ title, keyLabel, rows }: { title: string; keyLabel: string; rows: [string, CheckLine[]][] }): ReactElement {
  return (
    <section className="flex flex-col gap-2.5">
      <h3 className="text-sm font-semibold">{title}</h3>
      {/* колонки одной ширины во всех разбивках — таблицы друг под другом читаются как одна */}
      <TableCard fixed>
        <TableHeader className={THEAD}>
          <TableRow className="hover:bg-transparent">
            <TableHead className="px-3">{keyLabel}</TableHead>
            <TableHead className={cn(HN, 'w-24 max-sm:hidden')}>Строк</TableHead>
            <TableHead className={cn(HN, 'w-32 max-sm:w-24')}>По счёту</TableHead>
            <TableHead className={cn(HN, 'w-32 max-sm:w-24')}>Расчёт сейчас</TableHead>
            <TableHead className={cn(HN, 'w-28 pr-3 max-sm:w-16')}>
              <span className="max-sm:sr-only">Отклонение</span>
            </TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {rows.map(([k, ls]) => {
            const fact = ls.reduce((a, l) => a + l.fact, 0);
            const now = ls.reduce((a, l) => a + l.now, 0);
            return (
              <TableRow key={k}>
                <TableCell className="px-3 whitespace-normal">
                  <div className="font-medium">{k}</div>
                  <div className="text-xs text-muted-foreground tabular-nums sm:hidden">
                    {ls.length} {linesWord(ls.length)}
                  </div>
                </TableCell>
                <TableCell className="text-right text-muted-foreground tabular-nums max-sm:hidden">
                  {ls.length} {linesWord(ls.length)}
                </TableCell>
                <TableCell className="text-right">
                  <Money value={fact} />
                </TableCell>
                <TableCell className="text-right">
                  <Money value={now} />
                </TableCell>
                <TableCell className="pr-3 text-right">
                  <DiffBadge calc={now} fact={fact} />
                </TableCell>
              </TableRow>
            );
          })}
        </TableBody>
      </TableCard>
    </section>
  );
}

function lineWhere(l: CheckLine): string {
  return `${l.order.title || 'Без названия'}${l.order.invoice ? ` · счёт ${invoiceTitle(l.order.invoice)}` : ''}`;
}

/** Строки всех счетов, сначала — с наибольшим расхождением: таблица, на телефоне — карточки */
function LinesList({ lines, narrow }: { lines: CheckLine[]; narrow: boolean }): ReactElement {
  if (narrow)
    return (
      <ul className="surface-card divide-y">
        {lines.map((l) => (
          <li key={l.key} className="flex flex-col gap-2 px-3.5 py-3">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <div className="text-[13px] leading-snug font-medium">{l.text}</div>
                <div className="mt-0.5 text-xs text-muted-foreground">{lineWhere(l)}</div>
              </div>
              <DiffBadge calc={l.now} fact={l.fact} className="mt-px shrink-0" />
            </div>
            <dl className="grid grid-cols-3 gap-2 text-xs">
              <div>
                <dt className="text-muted-foreground">По счёту</dt>
                <dd className="font-medium">
                  <Money value={l.fact} />
                </dd>
              </div>
              <div>
                <dt className="text-muted-foreground">Тогда</dt>
                <dd className="text-muted-foreground">
                  <Money value={l.then} />
                </dd>
              </div>
              <div>
                <dt className="text-muted-foreground">Сейчас</dt>
                <dd>
                  <Money value={l.now} />
                </dd>
              </div>
            </dl>
          </li>
        ))}
      </ul>
    );
  return (
    <TableCard minWidth={680}>
      <TableHeader className={THEAD}>
        <TableRow className="hover:bg-transparent">
          <TableHead className="px-3">Строка счёта</TableHead>
          <TableHead className={HN}>По счёту</TableHead>
          <TableHead className={HN}>Расчёт тогда</TableHead>
          <TableHead className={HN}>Расчёт сейчас</TableHead>
          <TableHead className={cn(HN, 'w-16 pr-3')}>
            <span className="sr-only">Отклонение</span>
          </TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {lines.map((l) => (
          <TableRow key={l.key}>
            <TableCell className="px-3 whitespace-normal">
              <div>{l.text}</div>
              <div className="text-xs text-muted-foreground">{lineWhere(l)}</div>
            </TableCell>
            <TableCell className="text-right font-medium">
              <Money value={l.fact} />
            </TableCell>
            <TableCell className="text-right text-muted-foreground">
              <Money value={l.then} />
            </TableCell>
            <TableCell className="text-right">
              <Money value={l.now} />
            </TableCell>
            <TableCell className="pr-3 text-right">
              <DiffBadge calc={l.now} fact={l.fact} />
            </TableCell>
          </TableRow>
        ))}
      </TableBody>
    </TableCard>
  );
}

function CheckSkeleton(): ReactElement {
  return (
    <div className="flex flex-col gap-4" aria-busy="true" aria-label="Загрузка">
      <div className="grid gap-3 sm:grid-cols-3">
        {[0, 1, 2].map((i) => (
          <div key={i} className="surface-card flex flex-col gap-2.5 p-4">
            <Skeleton className="h-3 w-24" />
            <Skeleton className="h-7 w-32" />
            <Skeleton className="h-3 w-28" />
          </div>
        ))}
      </div>
      <Skeleton className="h-24 rounded-xl" />
      <Skeleton className="h-48 rounded-xl" />
    </div>
  );
}

export function CheckTab({ active }: { active: boolean }): ReactElement {
  const [st, retry] = useLoad(active, invoicedOrders);
  const book = useStore((s) => s.prices.book);
  const settings = useStore((s) => s.settings);
  const narrow = !useMediaQuery('(min-width: 640px)');
  // пересчёт по текущим расценкам и ценам: book и settings — входы checkLines (берёт их из хранилища)
  const lines = useMemo(() => (st.state === 'ready' ? checkLines(st.data) : []), [st, book, settings]);
  if (st.state === 'loading') return <CheckSkeleton />;
  if (st.state === 'error') return <LoadError message={st.message} retry={retry} />;
  if (!lines.length)
    return (
      <Empty className="relative overflow-hidden border border-dashed py-14">
        <div aria-hidden className="pointer-events-none absolute inset-0 bg-blueprint" />
        <EmptyHeader className="relative">
          <EmptyMedia variant="icon" className="size-10 rounded-xl bg-card shadow-xs ring-1 ring-foreground/8">
            <FileCheck className="size-5" />
          </EmptyMedia>
          <EmptyTitle className="text-base">Пока не с чем сверять</EmptyTitle>
          <EmptyDescription>
            Внесите счёт цеха хотя бы к одному заказу из истории. Тогда здесь будет видно, насколько текущие расценки и цены mc.ru сходятся с тем, что
            цеха выставляют на самом деле.
          </EmptyDescription>
        </EmptyHeader>
        <EmptyContent className="relative">
          <Button type="button" variant="outline" size="sm" onClick={() => openSheet({ kind: 'history', tab: 'orders' })}>
            К заказам
          </Button>
        </EmptyContent>
      </Empty>
    );
  const by = (f: (l: CheckLine) => string): [string, CheckLine[]][] => {
    const m = new Map<string, CheckLine[]>();
    for (const l of lines) m.set(f(l), [...(m.get(f(l)) ?? []), l]);
    return [...m.entries()].sort((a, b) => b[1].reduce((x, l) => x + l.fact, 0) - a[1].reduce((x, l) => x + l.fact, 0));
  };
  const fact = lines.reduce((a, l) => a + l.fact, 0);
  const now = lines.reduce((a, l) => a + l.now, 0);
  const orders = new Set(lines.map((l) => l.order.id)).size;
  const maeNow = mae(lines, 'now');
  const maeThen = mae(lines, 'then');
  const sorted = lines.slice().sort((a, b) => Math.abs(diffPct(b.now, b.fact) ?? 0) - Math.abs(diffPct(a.now, a.fact) ?? 0));
  return (
    <div className="flex animate-fade-up flex-col gap-6">
      <div className="flex flex-col gap-3">
        <div className="grid gap-3 sm:grid-cols-3">
          <Kpi
            label="По счетам"
            value={<Money value={fact} />}
            sub={`${orders} ${plural(orders, 'заказ', 'заказа', 'заказов')} · ${lines.length} ${linesWord(lines.length)}`}
          />
          <Kpi label="Наш расчёт сейчас" value={<Money value={now} />} aside={<DiffBadge calc={now} fact={fact} />} sub="те же детали по текущим расценкам" />
          <Kpi
            label="Средняя ошибка по строке"
            value={pct1(maeNow)}
            aside={<ErrorTrend now={maeNow} then={maeThen} />}
            sub={`при сохранении было ${pct1(maeThen)}`}
          />
        </div>
        <AccuracyBar lines={lines} />
      </div>

      <div className="flex gap-2.5 rounded-lg bg-surface px-3.5 py-3 text-[13px] leading-normal text-pretty text-muted-foreground">
        <Info aria-hidden className="mt-0.5 size-4 shrink-0" />
        <p>
          «Сейчас» — те же детали по текущим расценкам и ценам mc.ru; «+» — расчёт выше счёта. Расхождение в одной группе материала или только у деталей
          с гибкой подсказывает, какую ставку поправить в{' '}
          <Button type="button" variant="link" className="h-auto p-0 text-[13px] font-medium" onClick={() => openSheet({ kind: 'settings' })}>
            «Расценках»
          </Button>
          .
        </p>
      </div>

      <Breakdown title="По материалу и толщине" keyLabel="Материал и толщина" rows={by((l) => l.group)} />
      <Breakdown title="С гибкой и без" keyLabel="Детали" rows={by((l) => (l.bends ? 'С гибкой' : 'Без гибки'))} />

      <section className="flex flex-col gap-2.5">
        <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-0.5">
          <h3 className="text-sm font-semibold">Строки счетов</h3>
          <span className="text-xs text-muted-foreground">сначала — с наибольшим расхождением</span>
        </div>
        <LinesList lines={sorted} narrow={narrow} />
      </section>
    </div>
  );
}
