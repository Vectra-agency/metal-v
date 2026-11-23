// «Счёт цеха»: строки счёта на оплату и к каким деталям заказа они относятся. Сопоставление найдено
// автоматически (обозначение детали в строке; «набор пластин из Ст3 толщиной 2 мм» — все детали этой
// группы), менеджер его проверяет и правит. По строкам — факт против нашего расчёта тех же деталей.
import { useMemo, useRef, useState, type ReactElement, type ReactNode } from 'react';
import NumberFlow from '@number-flow/react';
import { CircleCheck, CircleMinus } from 'lucide-react';
import { cn } from '@/lib/utils.ts';
import { Button } from '@/components/ui/button.tsx';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog.tsx';
import { Field, FieldLabel } from '@/components/ui/field.tsx';
import { Input } from '@/components/ui/input.tsx';
import { Select, SelectContent, SelectGroup, SelectItem, SelectLabel, SelectSeparator, SelectTrigger, SelectValue } from '@/components/ui/select.tsx';
import { TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table.tsx';
import { Loader2, Trash2, TriangleAlert } from '@/components/common/icons.ts';
import { isEditable } from '@/components/common/dom.ts';
import { Money } from '@/components/common/Money.tsx';
import { invoiceTotals, lineCalc, type HistoryInvoice, type HistoryOrder, type HistoryPart, type InvoiceLine } from '@/core/history.ts';
import { getMaterial } from '@/core/materials.ts';
import { n0, n2, NBSP, plural, rub0, thick } from '@/format.ts';
import { useMediaQuery } from '@/hooks/useMediaQuery.ts';
import { closeDialog } from '@/store/actions.ts';
import { removeInvoice, saveInvoice } from '@/store/historyActions.ts';
import { useStore } from '@/store/store.ts';
import { DiffBadge, supplierName, TableCard, THEAD } from './shared.tsx';

const NONE = 'none';
const groupKeyOf = (p: HistoryPart) => `${p.materialId}|${p.thickness}`;

interface Choice {
  value: string;
  label: string;
  ids: string[];
}

function choicesOf(order: HistoryOrder): { groups: Choice[]; parts: Choice[] } {
  const active = order.parts.filter((p) => !p.disabled);
  const byGroup = new Map<string, HistoryPart[]>();
  for (const p of active) byGroup.set(groupKeyOf(p), [...(byGroup.get(groupKeyOf(p)) ?? []), p]);
  const groups = [...byGroup.entries()]
    .filter(([, ps]) => ps.length > 1)
    .map(([k, ps]) => ({
      value: `g:${k}`,
      label: `Все детали ${getMaterial(ps[0].materialId).short} ${thick(ps[0].thickness)} (${ps.length})`,
      ids: ps.map((p) => p.id),
    }));
  const parts = active.map((p) => ({
    value: `p:${p.id}`,
    label: `${p.name} · ${getMaterial(p.materialId).short} ${thick(p.thickness)} · ${n0(p.qty)}${NBSP}шт`,
    ids: [p.id],
  }));
  return { groups, parts };
}

const sameSet = (a: string[], b: string[]) => a.length === b.length && a.every((x) => b.includes(x));

/** Состояние строки счёта: не относится к расчёту / отнесена, но нашего расчёта нет / отнесена */
function LineStatus({ line, calc }: { line: InvoiceLine; calc: number | null }): ReactElement {
  if (!line.partIds.length)
    return (
      <span title="Не относится к расчёту">
        <CircleMinus aria-hidden className="size-4 text-muted-foreground/60" />
        <span className="sr-only">Не относится к расчёту</span>
      </span>
    );
  if (calc == null)
    return (
      <span title="Для этих деталей нет нашего расчёта">
        <TriangleAlert aria-hidden className="size-4 text-warn" />
        <span className="sr-only">Для этих деталей нет нашего расчёта</span>
      </span>
    );
  return (
    <span title="Отнесена к деталям">
      <CircleCheck aria-hidden className="size-4 text-ok" />
      <span className="sr-only">Отнесена к деталям</span>
    </span>
  );
}

/** Итог, который меняется на глазах при сопоставлении строк: цифры докручиваются, диктор читает обычный текст */
function FlowRub({ value }: { value: number }): ReactElement {
  return (
    <span className="inline-block whitespace-nowrap">
      <span className="sr-only">{rub0(value)}</span>
      <NumberFlow aria-hidden value={Math.round(value) || 0} locales="ru-RU" format={{ maximumFractionDigits: 0 }} suffix={`${NBSP}₽`} />
    </span>
  );
}

function Stat({ label, children, className }: { label: string; children: ReactNode; className?: string }): ReactElement {
  return (
    <div className={cn('flex min-w-0 flex-col gap-0.5', className)}>
      <span className="text-xs text-muted-foreground">{label}</span>
      <span className="flex h-6 items-center gap-2 text-base font-semibold tabular-nums">{children}</span>
    </div>
  );
}

function InvoiceForm({ order, draft, header }: { order: HistoryOrder; draft: HistoryInvoice; header: ReactNode }): ReactElement {
  const [inv, setInv] = useState<HistoryInvoice>(draft);
  const [busy, setBusy] = useState(false);
  const wide = useMediaQuery('(min-width: 768px)');
  const { groups, parts } = useMemo(() => choicesOf(order), [order]);
  const byValue = useMemo(() => new Map([...groups, ...parts].map((c) => [c.value, c])), [groups, parts]);
  const preview: HistoryOrder = useMemo(() => ({ ...order, invoice: inv }), [order, inv]);
  const totals = useMemo(() => invoiceTotals(preview), [preview]);
  const assigned = new Set(inv.lines.flatMap((l) => l.partIds));
  const missing = order.parts.filter((p) => !p.disabled && p.calc && !assigned.has(p.id));

  const valueOf = (ids: string[]): string => {
    if (!ids.length) return NONE;
    const hit = [...groups, ...parts].find((c) => sameSet(c.ids, ids));
    return hit ? hit.value : `k:${ids.join(',')}`;
  };
  const setLine = (i: number, ids: string[]) => setInv((x) => ({ ...x, lines: x.lines.map((l, k) => (k === i ? { ...l, partIds: ids } : l)) }));
  const save = async () => {
    setBusy(true);
    const ok = await saveInvoice(order, inv);
    if (!ok) setBusy(false);
  };

  const target = (l: InvoiceLine, i: number, value: string, className?: string) => (
    <Select value={value} onValueChange={(v) => setLine(i, v === NONE ? [] : (byValue.get(v)?.ids ?? l.partIds))}>
      <SelectTrigger
        size="sm"
        className={cn('w-full max-w-full pointer-coarse:data-[size=sm]:h-9', value === NONE && 'text-muted-foreground', className)}
        aria-label={`К чему относится строка ${l.n}`}
      >
        <SelectValue />
      </SelectTrigger>
      <SelectContent position="popper" className="max-h-80">
        <SelectItem value={NONE}>Не относится к расчёту</SelectItem>
        {value.startsWith('k:') && (
          <SelectItem value={value}>
            {l.partIds.length} {plural(l.partIds.length, 'деталь', 'детали', 'деталей')}:{' '}
            {l.partIds
              .map((id) => order.parts.find((p) => p.id === id)?.name ?? id)
              .slice(0, 3)
              .join(', ')}
            {l.partIds.length > 3 ? '…' : ''}
          </SelectItem>
        )}
        {groups.length > 0 && (
          <>
            <SelectSeparator />
            <SelectGroup>
              <SelectLabel>Группа деталей</SelectLabel>
              {groups.map((c) => (
                <SelectItem key={c.value} value={c.value}>
                  {c.label}
                </SelectItem>
              ))}
            </SelectGroup>
          </>
        )}
        <SelectSeparator />
        <SelectGroup>
          <SelectLabel>Деталь</SelectLabel>
          {parts.map((c) => (
            <SelectItem key={c.value} value={c.value}>
              {c.label}
            </SelectItem>
          ))}
        </SelectGroup>
      </SelectContent>
    </Select>
  );
  const qtyLine = (l: InvoiceLine) => (
    <>
      {n2(l.qty).replace(/,00$/, '')} {l.unit} × <Money value={l.price} kop />
    </>
  );

  return (
    <>
      {/* на широком экране прокручиваются только строки (шапка, итоги и кнопки на месте); на узком — всё, кроме кнопок */}
      <div className="flex min-h-0 flex-1 flex-col max-md:overflow-y-auto max-md:overscroll-contain">
        {header}
        <div className="flex flex-col gap-4 px-5 py-4 md:min-h-0 md:flex-1 md:overflow-y-auto md:overscroll-contain">
          <div className="grid grid-cols-2 gap-3 md:grid-cols-[1fr_9rem_10rem]">
            <Field className="col-span-2 md:col-span-1">
              <FieldLabel htmlFor="inv-supplier">Цех</FieldLabel>
              <Input id="inv-supplier" value={inv.supplier} onChange={(e) => setInv({ ...inv, supplier: e.target.value })} placeholder="ООО «…»" className="pointer-coarse:h-9" />
            </Field>
            <Field>
              <FieldLabel htmlFor="inv-number">Номер счёта</FieldLabel>
              <Input id="inv-number" value={inv.number} onChange={(e) => setInv({ ...inv, number: e.target.value })} placeholder="б/н" className="pointer-coarse:h-9" />
            </Field>
            <Field>
              <FieldLabel htmlFor="inv-date">Дата</FieldLabel>
              <Input id="inv-date" type="date" value={inv.date ?? ''} onChange={(e) => setInv({ ...inv, date: e.target.value || null })} className="pointer-coarse:h-9" />
            </Field>
          </div>

          {wide ? (
            <TableCard>
              <TableHeader className={THEAD}>
                <TableRow className="hover:bg-transparent">
                  <TableHead className="w-16 px-3">№</TableHead>
                  <TableHead>Строка счёта</TableHead>
                  <TableHead className="text-right">Сумма</TableHead>
                  <TableHead className="w-[17rem]">Относится к</TableHead>
                  <TableHead className="text-right">Наш расчёт</TableHead>
                  <TableHead className="w-16 pr-3 text-right">
                    <span className="sr-only">Отклонение</span>
                  </TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {inv.lines.map((l, i) => {
                  const calc = l.partIds.length ? lineCalc(preview, l) : null;
                  const off = !l.partIds.length;
                  return (
                    <TableRow key={i} className={cn(off && 'text-muted-foreground')}>
                      <TableCell className="px-3 align-top">
                        <span className="inline-flex items-center gap-2 pt-1 tabular-nums">
                          <LineStatus line={l} calc={calc} />
                          <span className="text-muted-foreground">{l.n}</span>
                        </span>
                      </TableCell>
                      <TableCell className="align-top whitespace-normal">
                        <div className="pt-1 leading-snug">{l.text}</div>
                        <div className="text-xs text-muted-foreground tabular-nums">{qtyLine(l)}</div>
                      </TableCell>
                      <TableCell className="text-right align-top">
                        <Money value={l.sum} className={cn('inline-block pt-1', !off && 'font-medium')} />
                      </TableCell>
                      <TableCell className="align-top">{target(l, i, valueOf(l.partIds), 'w-[17rem]')}</TableCell>
                      <TableCell className="text-right align-top">
                        <span className="inline-block pt-1">{calc != null ? <Money value={calc} /> : <span className="text-muted-foreground">—</span>}</span>
                      </TableCell>
                      <TableCell className="pr-3 text-right align-top">
                        <span className="inline-block pt-0.5">
                          <DiffBadge calc={calc} fact={l.sum} />
                        </span>
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </TableCard>
          ) : (
            // телефон: строка счёта — карточка, выбор деталей во всю ширину
            <ul className="surface-card divide-y">
              {inv.lines.map((l, i) => {
                const calc = l.partIds.length ? lineCalc(preview, l) : null;
                return (
                  <li key={i} className="flex flex-col gap-2 px-3.5 py-3">
                    <div className="flex items-start gap-2.5">
                      <span className="mt-0.5 shrink-0">
                        <LineStatus line={l} calc={calc} />
                      </span>
                      <div className="min-w-0 flex-1">
                        <div className="text-[13px] leading-snug">
                          <span className="text-muted-foreground tabular-nums">{l.n}.</span> {l.text}
                        </div>
                        <div className="text-xs text-muted-foreground tabular-nums">{qtyLine(l)}</div>
                      </div>
                      <Money value={l.sum} className="shrink-0 text-[13px] font-medium" />
                    </div>
                    {target(l, i, valueOf(l.partIds))}
                    {calc != null && (
                      <div className="flex items-center justify-end gap-2 text-xs text-muted-foreground">
                        наш расчёт <Money value={calc} className="text-foreground" />
                        <DiffBadge calc={calc} fact={l.sum} />
                      </div>
                    )}
                  </li>
                );
              })}
            </ul>
          )}

          {(totals.unmatched > 0 || missing.length > 0) && (
            <div className="flex flex-col gap-2 text-[13px]">
              {totals.unmatched > 0 && (
                <p className="flex items-start gap-2 text-muted-foreground">
                  <CircleMinus aria-hidden className="mt-0.5 size-4 shrink-0 text-muted-foreground/60" />
                  <span>
                    {totals.unmatched} {plural(totals.unmatched, 'строка', 'строки', 'строк')} не {plural(totals.unmatched, 'относится', 'относятся', 'относятся')} к
                    расчёту (металл клиента, доставка, листы на склад).
                  </span>
                </p>
              )}
              {missing.length > 0 && (
                <p className="flex items-start gap-2 rounded-lg bg-warn-soft px-3 py-2 text-warn">
                  <TriangleAlert aria-hidden className="mt-0.5 size-4 shrink-0" />
                  <span>
                    Без строки счёта: {missing.slice(0, 6).map((p) => p.name).join(', ')}
                    {missing.length > 6 ? ` и ещё ${missing.length - 6}` : ''} — по ним факта не будет.
                  </span>
                </p>
              )}
            </div>
          )}
        </div>

        {/* итоги — над кнопками; меняются сразу при выборе деталей */}
        <div className="grid grid-cols-2 gap-x-8 gap-y-3 border-t bg-card px-5 py-3.5 sm:flex sm:flex-wrap sm:items-start">
          <Stat label="Всего по счёту">
            <Money value={inv.total} />
          </Stat>
          <Stat label="Отнесено к деталям">
            <FlowRub value={totals.fact} />
          </Stat>
          <Stat label="Наш расчёт тех же деталей">
            <FlowRub value={totals.calc} />
            <DiffBadge calc={totals.calc} fact={totals.fact} />
          </Stat>
        </div>
      </div>

      {/* кнопки одной строкой и на телефоне: «Убрать счёт» там — только значок (подпись — для чтения с экрана) */}
      <DialogFooter className="m-0 flex-row items-center justify-end gap-2 rounded-b-2xl px-5 py-3.5">
        {order.invoice && (
          <Button
            type="button"
            variant="ghost"
            className="me-auto text-destructive hover:bg-destructive/10 hover:text-destructive max-sm:px-2 pointer-coarse:h-9"
            disabled={busy}
            onClick={() => void removeInvoice(order)}
            title="Убрать счёт из истории (можно вернуть)"
          >
            <Trash2 data-icon="inline-start" />
            <span className="max-sm:sr-only">Убрать счёт из истории</span>
          </Button>
        )}
        <Button type="button" variant="outline" onClick={closeDialog} className="pointer-coarse:h-9">
          Отмена
        </Button>
        <Button type="button" disabled={busy} onClick={() => void save()} className="pointer-coarse:h-9">
          {busy && <Loader2 className="animate-spin" data-icon="inline-start" />}
          Сохранить счёт
        </Button>
      </DialogFooter>
    </>
  );
}

export function InvoiceDialog(): ReactElement | null {
  const dialog = useStore((s) => s.ui.dialog);
  const contentRef = useRef<HTMLDivElement>(null);
  if (dialog?.kind !== 'invoice') return null;
  const { order, draft } = dialog;
  return (
    <Dialog open onOpenChange={(o) => !o && closeDialog()}>
      <DialogContent
        ref={contentRef}
        className="flex max-h-[92dvh] flex-col gap-0 overflow-hidden p-0 sm:max-w-5xl"
        onEscapeKeyDown={(e) => isEditable(e.target) && e.preventDefault()}
        // фокус — на окно, а не в поле «Цех»: главное здесь — проверить строки; ввод по ошибке не затрёт цех,
        // а на телефоне не выскочит клавиатура
        onOpenAutoFocus={(e) => {
          e.preventDefault();
          contentRef.current?.focus();
        }}
      >
        <InvoiceForm
          key={`${order.id}|${draft.addedAt}`}
          order={order}
          draft={draft}
          header={
            <DialogHeader className="gap-1.5 border-b px-5 pt-5 pb-4 pr-12">
              <DialogTitle className="text-lg">
                Счёт цеха{draft.supplier ? ` · ${supplierName(draft.supplier)}` : ''}
              </DialogTitle>
              <DialogDescription className="text-pretty">
                Заказ «{order.title || 'без названия'}»: проверьте, к каким деталям относится каждая строка счёта. Факт по счёту сохранится в истории — по
                нему видно, насколько точен расчёт, и он подскажет цену, когда деталь закажут снова.
              </DialogDescription>
            </DialogHeader>
          }
        />
      </DialogContent>
    </Dialog>
  );
}
