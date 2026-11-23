// Карточка позиции — немодальная боковая панель (на телефоне — снизу): замечания, цена, параметры, чертёж, PDF,
// анализ ИИ, «как получилась цена», доп. работы, примечание, предупреждения. Таблица остаётся доступной:
// щелчок по другой строке переключает карточку, ↑/↓ (не в поле) — соседние позиции в порядке таблицы.
// kind 'item' — замечание уровня заказа во время разбора по очереди (панель — P3).
import { useEffect, useMemo, useRef, useState, type KeyboardEvent, type ReactElement, type ReactNode } from 'react';
import { changesFor, effectivePositions, pendingOffers } from '@/ai/apply.ts';
import type { AttentionKind } from '@/attention.ts';
import { Button } from '@/components/ui/button.tsx';
import { Kbd } from '@/components/ui/kbd.tsx';
import { ScrollArea } from '@/components/ui/scroll-area.tsx';
import { Sheet, SheetContent, SheetDescription, SheetTitle } from '@/components/ui/sheet.tsx';
import { Textarea } from '@/components/ui/textarea.tsx';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip.tsx';
import { AiReviewSection } from '@/components/ai/AiReviewSection.tsx';
import { BendsSection } from './BendsSection.tsx';
import { DxfCheckSection } from './DxfCheckSection.tsx';
import { HistorySection, useHasHistory } from '@/components/history/HistoryMatches.tsx';
import { AttentionItemPanel } from '@/components/ai/AttentionItemPanel.tsx';
import { AttentionItemView } from '@/components/ai/AttentionItemView.tsx';
import { TriageHeader } from '@/components/ai/TriageHeader.tsx';
import { isEditable } from '@/components/common/dom.ts';
import { ChevronDown, ChevronUp, CircleMinus, CopyPlus, OctagonAlert, Trash2, TriangleAlert, X } from '@/components/common/icons.ts';
import { PartPreview } from '@/components/common/PartPreview.tsx';
import { PdfBadge } from '@/components/positions/PdfBadge.tsx';
import { isUnpriced, rowsFor, uncoveredWarnings, visibleRows } from '@/components/positions/rowModel.ts';
import { StatusCell } from '@/components/positions/StatusCell.tsx';
import { CirclePlus, Ruler } from 'lucide-react';
import { useMediaQuery } from '@/hooks/useMediaQuery.ts';
import { cn } from '@/lib/utils.ts';
import { dxfBlocked, type OrderPosition } from '@/order.ts';
import { closeSheet, duplicatePosition, editPosition, flashRow, openPosition, removePositions } from '@/store/actions.ts';
import { triageNext, triagePrev } from '@/store/aiActions.ts';
import { useDerived } from '@/store/derived.tsx';
import { getState, useStore } from '@/store/store.ts';
import type { SheetState } from '@/store/types.ts';
import { DrawingSection } from './DrawingSection.tsx';
import { ExtrasEditor } from './ExtrasEditor.tsx';
import { ManualDims, PdfBlock } from './PdfBlock.tsx';
import { ParamsSection } from './ParamsSection.tsx';
import { PriceSteps } from './PriceSteps.tsx';
import { PriceSummary } from './PriceSummary.tsx';
import { Section } from './Section.tsx';

/** Имена файлов позиции: «деталь.dxf · деталь.pdf» */
function fileNames(p: OrderPosition): string {
  if (p.source === 'manual') return 'Деталь без чертежа';
  const names = [p.fileName, p.pdf?.meta.fileName].filter((x, i, a): x is string => !!x && a.indexOf(x) === i);
  return names.join(' · ') || '—';
}

/** Порядок позиций в таблице сейчас (фильтр, поиск, сортировка) */
function useVisibleIds(): string[] {
  const d = useDerived();
  const order = useStore((s) => s.order);
  const addedIds = useStore((s) => s.pipeline.addedIds);
  const filter = useStore((s) => s.ui.filter);
  const search = useStore((s) => s.ui.search);
  const sort = useStore((s) => s.ui.sort);
  const visible = visibleRows(rowsFor(order, d, addedIds), filter, search, sort, !!order.ai);
  return useMemo(() => visible.map((m) => m.base.id), [visible]);
}

/** Позиция по id сейчас (живое значение, без задержки пересчёта) и она же с предложениями ИИ */
function useLivePosition(id: string): { base: OrderPosition | undefined; pos: OrderPosition | undefined } {
  const base = useStore((s) => s.order.positions.find((p) => p.id === id));
  const ai = useStore((s) => s.order.ai);
  const pos = useMemo(() => (base ? effectivePositions([base], ai)[0] : undefined), [base, ai]);
  return { base, pos };
}

/** Кнопка-значок шапки с подсказкой и клавишей: «Следующая позиция ↓», «Закрыть Esc» */
function HeaderButton({ label, hint, kbd, disabled, onClick, children }: { label: string; hint: string; kbd: string; disabled?: boolean; onClick: () => void; children: ReactNode }): ReactElement {
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <Button size="icon-sm" variant="ghost" aria-label={label} disabled={disabled} onClick={onClick} className="text-muted-foreground hover:text-foreground pointer-coarse:size-9">
          {children}
        </Button>
      </TooltipTrigger>
      <TooltipContent side="bottom">
        {hint} <Kbd>{kbd}</Kbd>
      </TooltipContent>
    </Tooltip>
  );
}

const PAD = 'px-4 sm:px-5';

// ---------- шапка ----------

function NavHeader({ id, ids }: { id: string; ids: string[] }): ReactElement {
  const { pos } = useLivePosition(id);
  const items = useDerived().attention.byPosition.get(id) ?? [];
  const inScope = useStore((s) => !!s.order.ai && (!s.order.aiScope?.length || s.order.aiScope.includes(id)));
  const i = ids.indexOf(id);
  const prev = i > 0 ? ids[i - 1] : null;
  const next = i >= 0 && i < ids.length - 1 ? ids[i + 1] : null;
  // при разборе по очереди ↑/↓ листают замечания (TriageHeader) — свой счётчик позиций не показываем, чтобы не путать
  const triage = useStore((s) => !!s.ui.triage);
  return (
    <div className="border-b border-border/70">
      <TriageHeader />
      <div className={cn('flex items-start gap-3 pt-3.5 pb-3', PAD)}>
        {/* эскиз — узнать деталь, не читая обозначение */}
        <div aria-hidden className="grid size-11 shrink-0 place-items-center rounded-lg bg-surface ring-1 ring-foreground/6 ring-inset max-sm:hidden">
          <PartPreview preview={pos?.preview} className={cn(pos?.disabled && 'opacity-50')} />
        </div>
        <div className="min-w-0 flex-1">
          <div className="flex items-start gap-3">
            <SheetTitle tabIndex={-1} className="min-w-0 flex-1 truncate pt-px text-[17px] leading-6 font-semibold tracking-tight outline-none" title={pos?.name}>
              {pos?.name ?? 'Позиция удалена'}
            </SheetTitle>
            <div className="-mt-0.5 -mr-1.5 flex shrink-0 items-center gap-0.5">
              {!triage && (
                <>
                  {i >= 0 && (
                    <span className="mr-1 text-xs text-muted-foreground tabular-nums max-sm:hidden">
                      {i + 1} из {ids.length}
                    </span>
                  )}
                  <HeaderButton label="Предыдущая позиция (↑)" hint="Предыдущая позиция" kbd="↑" disabled={!prev} onClick={() => prev && openPosition(prev)}>
                    <ChevronUp />
                  </HeaderButton>
                  <HeaderButton label="Следующая позиция (↓)" hint="Следующая позиция" kbd="↓" disabled={!next} onClick={() => next && openPosition(next)}>
                    <ChevronDown />
                  </HeaderButton>
                  <span aria-hidden className="mx-1 h-4 w-px bg-border" />
                </>
              )}
              <HeaderButton label="Закрыть" hint="Закрыть" kbd="Esc" onClick={closeSheet}>
                <X />
              </HeaderButton>
            </div>
          </div>
          {/* значки и файлы — на всю ширину (и под кнопками): на телефоне умещаются в строку */}
          {pos && (
            <div className="mt-1 flex min-w-0 flex-wrap items-center gap-x-2.5 gap-y-1">
              <PdfBadge p={pos} />
              <StatusCell items={items} inScope={inScope} word />
              <SheetDescription className="min-w-0 truncate text-xs" title={fileNames(pos)}>
                {fileNames(pos)}
              </SheetDescription>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

// ---------- тело карточки позиции ----------

/** Плашка вместо сводки цены: позиция исключена или цена не посчитана — с действием, которое это решает */
function PriceNotice({ tone, icon, children, action }: { tone: 'muted' | 'danger'; icon: ReactNode; children: ReactNode; action?: ReactNode }): ReactElement {
  return (
    <div
      className={cn(
        'flex flex-wrap items-center gap-x-3 gap-y-2 rounded-xl px-3.5 py-3 text-sm ring-1 ring-inset',
        tone === 'danger' ? 'bg-danger-soft text-danger ring-danger/20' : 'bg-surface text-muted-foreground ring-foreground/5',
      )}
    >
      <span className="flex min-w-0 flex-1 basis-60 items-start gap-2">
        <span aria-hidden className="mt-0.5 shrink-0 [&_svg]:size-4">
          {icon}
        </span>
        <span className={cn(tone === 'muted' && 'text-foreground')}>{children}</span>
      </span>
      {action}
    </div>
  );
}

function PositionBody({ sheet }: { sheet: Extract<SheetState, { kind: 'position' }> }): ReactElement {
  const id = sheet.id;
  const d = useDerived();
  const { base, pos } = useLivePosition(id);
  const ai = useStore((s) => s.order.ai);
  const markupPct = useStore((s) => s.order.markupPct);
  const settings = useStore((s) => s.settings);
  const triageItem = useStore((s) => (s.ui.triage ? s.ui.triage.ids[s.ui.triage.index] : null));
  const hasHistory = useHasHistory(id);
  const changes = useMemo(() => (base && ai ? changesFor(base, ai) : []), [base, ai]);
  const offers = useMemo(() => (base && ai ? pendingOffers(ai, [base]).map((o) => o.s) : []), [base, ai]);
  // запрос «Задать габарит» (каждый новый — снова открыть форму и поставить фокус); только для той позиции,
  // для которой он был: ↑/↓ к соседней не открывают у неё форму и не забирают фокус
  const [dims, setDims] = useState({ id, n: 0 });
  useEffect(() => {
    if (sheet.focus === 'dims') setDims((x) => ({ id: sheet.id, n: x.n + 1 }));
  }, [sheet]);
  const dimsNonce = dims.id === id ? dims.n : 0;
  const askDims = () => setDims((x) => ({ id, n: (x.id === id ? x.n : 0) + 1 }));

  if (!base || !pos) {
    return (
      <div className={cn('py-5 text-sm text-muted-foreground', PAD)}>
        Позиции больше нет в заказе.{' '}
        <Button variant="link" size="sm" className="px-0" onClick={closeSheet}>
          Закрыть
        </Button>
      </div>
    );
  }
  const r = d.res.positions.get(id);
  const g = r ? d.res.groups.find((x) => x.key === r.groupKey) : undefined;
  const line = d.quote.linesById.get(id);
  const kop = d.quote.settings.rounding === 'kop';
  const items = d.attention.byPosition.get(id) ?? [];
  const kinds = new Set<AttentionKind>(d.attention.items.filter((i) => i.positionId === id).map((i) => i.kind));
  const warnings = uncoveredWarnings(pos, r, kinds);
  const unpriced = isUnpriced(pos);
  const off = !!pos.disabled;
  const showDims = !base.pdf && ((unpriced && !dxfBlocked(pos)) || dimsNonce > 0); // ошибка DXF — не размеры, а файл

  return (
    // разделы — через тонкую линию; ритм одинаковый (py-5). relative — блок отсчёта для sr-only и прочих absolute внутри:
    // иначе они «вылезают» из области прокрутки, и фокус/scrollIntoView сдвигает всю панель вместе с шапкой
    <div className={cn('relative flex flex-col divide-y divide-border/60 transition-opacity [&>*]:py-5 [&>*:first-child]:pt-4 [&>*:last-child]:pb-6', PAD, d.stale && 'opacity-90')}>
      <div className="space-y-4">
        {items.length > 0 && (
          <Section
            headingId="att-h"
            title="Требует внимания"
            aside={<span className="text-xs text-muted-foreground tabular-nums">{items.length}</span>}
          >
            <div className="divide-y divide-border/60 rounded-xl bg-surface px-3 ring-1 ring-foreground/5 ring-inset">
              {items.map((it) => (
                <AttentionItemView key={it.id} item={it} dense={false} current={it.id === triageItem} />
              ))}
            </div>
          </Section>
        )}

        {off ? (
          <PriceNotice
            tone="muted"
            icon={<CircleMinus />}
            action={
              <Button size="sm" variant="outline" onClick={() => editPosition(id, { disabled: false })}>
                <CirclePlus />
                Включить в расчёт
              </Button>
            }
          >
            Позиция исключена из расчёта.
          </PriceNotice>
        ) : unpriced && dxfBlocked(pos) ? (
          <PriceNotice
            tone="danger"
            icon={<OctagonAlert />}
            action={
              // тот же переход, что у замечания: прокрутить к «Проверке DXF» и поставить фокус на «Считать как есть»
              <Button size="sm" variant="outline" onClick={() => openPosition(id, { focus: 'dxf' })}>
                К проверке DXF
              </Button>
            }
          >
            Цена не посчитана: ошибка в файле DXF — см. «Проверка DXF» ниже
          </PriceNotice>
        ) : unpriced ? (
          <PriceNotice
            tone="danger"
            icon={<OctagonAlert />}
            action={
              <Button size="sm" variant="outline" onClick={askDims}>
                <Ruler />
                Задать габарит
              </Button>
            }
          >
            Цена не посчитана: нет размеров
          </PriceNotice>
        ) : r ? (
          <PriceSummary key={id} r={r} line={line} qty={pos.qty} kop={kop} markupPct={markupPct} />
        ) : (
          <PriceNotice tone="muted" icon={<span className="block size-4 animate-pulse rounded-full bg-muted-foreground/30" />}>
            Расчёт обновляется…
          </PriceNotice>
        )}
      </div>

      <ParamsSection base={base} pos={pos} changes={changes} offers={offers} />

      {showDims && (
        <Section headingId="dims-h" title="Габарит вручную">
          <ManualDims p={base} autoFocus={dimsNonce} onDone={() => setDims({ id, n: 0 })} />
        </Section>
      )}

      <DrawingSection key={`drawing-${id}`} p={pos} />

      <DxfCheckSection base={base} pos={pos} />

      <BendsSection base={base} pos={pos} changes={changes} />

      {base.pdf && <PdfBlock key={`pdf-${id}`} base={base} pos={pos} focusDims={dimsNonce} />}

      {/* без анализа ИИ раздел пустой — и обёртки нет, чтобы не было лишней линии */}
      {ai && (
        <div data-sheet-focus="ai">
          <AiReviewSection positionId={id} />
        </div>
      )}

      {!off && hasHistory && (
        <div data-sheet-focus="history">
          <HistorySection id={id} piece={r && !unpriced ? r.piece.total : null} materialId={pos.materialId} thickness={pos.thickness} />
        </div>
      )}

      <PriceSteps p={pos} r={r} g={g} line={line} kop={kop} settings={settings} markupPct={markupPct} unpriced={unpriced} />

      <ExtrasEditor base={base} pos={pos} r={r} />

      <section className="space-y-3">
        <label htmlFor={`note-${id}`} className="flex min-h-7 items-center gap-1.5 text-sm font-semibold tracking-tight">
          Примечание <span className="text-xs font-normal text-muted-foreground">— попадёт в КП</span>
        </label>
        <Textarea
          id={`note-${id}`}
          rows={2}
          value={base.note ?? ''}
          placeholder="Например: из двух частей, без вальцовки"
          onChange={(e) => editPosition(id, { note: e.target.value })}
          className="min-h-18 resize-y"
        />
      </section>

      {warnings.length > 0 && (
        <Section headingId="warn-h" title="Предупреждения">
          <ul className="space-y-1.5 rounded-xl bg-warn-soft px-3.5 py-3 text-sm text-warn ring-1 ring-warn/25 ring-inset">
            {warnings.map((w) => (
              <li key={w} className="flex items-start gap-2">
                <TriangleAlert aria-hidden className="mt-0.5 size-4 shrink-0" />
                <span>{w}</span>
              </li>
            ))}
          </ul>
        </Section>
      )}
    </div>
  );
}

function PositionFooter({ id }: { id: string }): ReactElement | null {
  const { pos } = useLivePosition(id);
  if (!pos) return null;
  const off = !!pos.disabled;
  // на телефоне кнопки выше (палец), «Дублировать» и «Удалить» — значками с подписью для диктора
  const btn = 'max-sm:h-9';
  return (
    <div className={cn('flex flex-wrap items-center gap-2 border-t border-border/70 bg-popover pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]', PAD)}>
      <Button
        variant="outline"
        className={btn}
        onClick={() => {
          const copy = duplicatePosition(id);
          if (copy) flashRow(copy);
        }}
      >
        <CopyPlus />
        <span className="max-sm:sr-only">Дублировать</span>
      </Button>
      <Button variant="outline" className={btn} onClick={() => editPosition(id, { disabled: !off })}>
        {off ? <CirclePlus /> : <CircleMinus />}
        {off ? 'Включить в расчёт' : 'Исключить из расчёта'}
      </Button>
      <Button variant="destructive" className={cn(btn, 'ml-auto')} onClick={() => removePositions([id])}>
        <Trash2 />
        <span className="max-sm:sr-only">Удалить</span>
      </Button>
    </div>
  );
}

// ---------- панель ----------

export function PositionSheet(): ReactElement | null {
  const sheet = useStore((s) => s.ui.sheet);
  const phone = useMediaQuery('(max-width: 767px)');
  const ids = useVisibleIds();
  const content = useRef<HTMLDivElement>(null);
  const lastId = useRef<string | null>(null);
  const idsRef = useRef(ids);
  idsRef.current = ids;
  const open = sheet?.kind === 'position' || sheet?.kind === 'item';
  const posId = sheet?.kind === 'position' ? sheet.id : null;
  if (posId) lastId.current = posId;

  // фокус на поле из запроса (openPosition(id, { focus })): прокрутить к нему и поставить курсор
  useEffect(() => {
    if (sheet?.kind !== 'position' || !sheet.focus || sheet.focus === 'dims') return;
    const t = setTimeout(() => {
      const box = content.current?.querySelector<HTMLElement>(`[data-sheet-focus="${sheet.focus}"]`);
      if (!box) return;
      box.scrollIntoView({ block: 'center' });
      box.querySelector<HTMLElement>('input, textarea, button, [tabindex]:not([tabindex="-1"])')?.focus();
    }, 60);
    return () => clearTimeout(t);
  }, [sheet]);

  if (!open) return null;

  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    // события из всплывающих списков (портал) и уже обработанные (Select, меню) — не наши
    if (e.defaultPrevented || !e.currentTarget.contains(e.target as Node)) return;
    if (isEditable(e.target) || e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return;
    const down = e.key === 'ArrowDown';
    const up = e.key === 'ArrowUp';
    if (getState().ui.triage) {
      if (down || e.code === 'KeyJ') {
        e.preventDefault();
        triageNext();
      } else if (up || e.code === 'KeyK') {
        e.preventDefault();
        triagePrev();
      }
      return;
    }
    const cur = getState().ui.sheet;
    if ((!down && !up) || cur?.kind !== 'position') return;
    e.preventDefault();
    const list = idsRef.current;
    const i = list.indexOf(cur.id);
    const next = i < 0 ? list[0] : list[i + (down ? 1 : -1)];
    if (!next) return;
    const from = e.target instanceof HTMLElement ? e.target : null;
    openPosition(next);
    // фокус был в разделе, который для новой позиции пересоздаётся (чертёж, PDF), — вернуть его на заголовок,
    // иначе он уйдёт на страницу и следующие ↑/↓ не сработают
    requestAnimationFrame(() => {
      if (from && !from.isConnected) content.current?.querySelector<HTMLElement>('[data-slot=sheet-title]')?.focus();
    });
  };

  return (
    <Sheet open modal={false} onOpenChange={(o) => !o && closeSheet()}>
      <SheetContent
        ref={content}
        side={phone ? 'bottom' : 'right'}
        showCloseButton={false}
        aria-label={posId ? 'Карточка позиции' : 'Замечание'}
        onInteractOutside={(e) => e.preventDefault()}
        onEscapeKeyDown={(e) => {
          // Esc в поле — сначала вернуть значение; следующий Esc закрывает
          if (isEditable(e.target)) e.preventDefault();
        }}
        onOpenAutoFocus={(e) => {
          e.preventDefault();
          content.current?.querySelector<HTMLElement>('[data-slot=sheet-title]')?.focus();
        }}
        onCloseAutoFocus={(e) => {
          // фокус — обратно на строку таблицы
          e.preventDefault();
          const id = lastId.current;
          if (id) document.querySelector<HTMLElement>(`tr[data-row-id="${CSS.escape(id)}"]`)?.focus({ preventScroll: true });
        }}
        onKeyDown={onKeyDown}
        className="gap-0 p-0 data-[side=bottom]:h-[92dvh] data-[side=right]:w-full data-[side=right]:sm:max-w-[640px] data-[side=right]:2xl:max-w-[760px]"
      >
        {sheet.kind === 'position' ? (
          <>
            <NavHeader id={sheet.id} ids={ids} />
            <ScrollArea className="min-h-0 flex-1">
              <PositionBody sheet={sheet} />
            </ScrollArea>
            <PositionFooter id={sheet.id} />
          </>
        ) : (
          <>
            <div className="border-b border-border/70">
              <TriageHeader />
              <div className={cn('flex items-center gap-2 py-3.5', PAD)}>
                <SheetTitle tabIndex={-1} className="min-w-0 flex-1 truncate text-[17px] leading-6 font-semibold tracking-tight outline-none">
                  Замечание по заказу
                </SheetTitle>
                <SheetDescription className="sr-only">Замечание из списка «Требует внимания»</SheetDescription>
                <div className="-mr-1.5">
                  <HeaderButton label="Закрыть" hint="Закрыть" kbd="Esc" onClick={closeSheet}>
                    <X />
                  </HeaderButton>
                </div>
              </div>
            </div>
            <ScrollArea className="min-h-0 flex-1">
              <div className={cn('relative py-4', PAD)}>
                <AttentionItemPanel itemId={sheet.itemId} />
              </div>
            </ScrollArea>
          </>
        )}
      </SheetContent>
    </Sheet>
  );
}
