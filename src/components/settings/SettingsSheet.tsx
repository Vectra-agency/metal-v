// «Расценки»: резка, гибка, материалы, раскрой и НДС, доп. операции, КП и цены.
// Правки применяются и сохраняются сразу (в этом браузере); «Сбросить» — только расценки (настройки КП остаются), с «Вернуть»;
// файл расценок = { ...settings, quote } — туда и обратно, битый файл → уведомление (без системных окон).
import { useEffect, useMemo, useRef, useState, type ChangeEvent, type ReactElement } from 'react';
import { Check, ChevronDown, CloudCheck, Download, RotateCcw, Upload } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button.tsx';
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@/components/ui/collapsible.tsx';
import { Sheet, SheetContent, SheetDescription, SheetFooter, SheetHeader, SheetTitle } from '@/components/ui/sheet.tsx';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs.tsx';
import { isEditable } from '@/components/common/dom.ts';
import { MATERIAL_BY_ID, type SheetPolicy } from '@/core/materials.ts';
import { normalizeCutRows } from '@/core/cutPrice.ts';
import { DEFAULT_SETTINGS, normalizeSheetRules, type ExtraRate, type Settings } from '@/core/pricing.ts';
import { DEFAULT_QUOTE, type PieceRounding, type QuoteSettings } from '@/quote.ts';
import { closeSheet, openSheet, resetSettings, setQuoteSettings, setSettings } from '@/store/actions.ts';
import { getState, useStore } from '@/store/store.ts';
import type { SettingsTab } from '@/store/types.ts';
import { undoToast } from '@/store/undo.ts';
import { BendingTab } from './BendingTab.tsx';
import { CuttingTab } from './CuttingTab.tsx';
import { ExtraOpsTab } from './ExtraOpsTab.tsx';
import { MaterialsTab } from './MaterialsTab.tsx';
import { NestingTab } from './NestingTab.tsx';
import { QuoteSettingsTab } from './QuoteSettingsTab.tsx';
import { MAX_ROWS, Points } from './shared.tsx';

const TABS: readonly [SettingsTab, string][] = [
  ['cut', 'Резка'],
  ['bend', 'Гибка'],
  ['mat', 'Материалы'],
  ['nest', 'Раскрой и НДС'],
  ['extra', 'Доп. операции'],
  ['quote', 'КП и цены'],
];

const FILE_NAME = 'расценки.json';
const READ_ERROR = 'Не удалось прочитать файл расценок';

// вкладка, на которой панель закрыли: открыть снова там же (и не мигать другой вкладкой при закрытии)
let lastTab: SettingsTab = 'cut';

const inToaster = (t: EventTarget | null) => t instanceof Element && !!t.closest('[data-sonner-toaster]');

// ---------- файл расценок ----------

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => !!v && typeof v === 'object' && !Array.isArray(v);
const isNum = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v) && v >= 0;
// название поля в уведомлении об ошибке — как в панели
const FIELD_NAME: Record<string, string> = {
  cutting: 'Резка',
  bending: 'Гибка',
  bendLenK: 'Множитель по длине гиба',
  bendSetup: 'Наладка листогиба на позицию',
  gap: 'Перемычка между деталями',
  margin: 'Поле по краю листа',
  bboxWastePct: 'Отход при списании «по габариту»',
  maxWastePct: 'Потолок отхода при раскрое',
  maxWasteWholePct: 'Потолок отхода «целыми листами»',
  markupPct: 'Наценка',
  vatPct: 'Ставка НДС',
  delivery: 'Доставка',
  priceMaxAgeHours: 'Обновлять цены mc.ru старше',
  policy: 'Списание металла',
  priceOverride: 'Цена металла, ₽/кг',
  sheetChoice: 'Выбор листа',
  sheetRules: 'Листы металла',
  matK: 'Множители материалов',
  extraRates: 'Доп. операции',
  quote: 'Настройки КП',
  'quote.rounding': 'Цена за шт в КП',
  'quote.validityDays': 'Цены действительны',
  'quote.header': 'Шапка КП',
  'quote.signature': 'Подпись',
  'quote.terms': 'Условия',
  'quote.showMaterial': 'Материал и толщина',
  'quote.showNotes': 'Примечания',
  'quote.showSketch': 'Эскизы деталей',
  'quote.amountInWords': 'Сумма прописью',
};
const bad = (key: string): never => {
  throw new Error(`Неверное поле: «${FIELD_NAME[key] ?? key}»`);
};

/** Таблица расценок: от 1 до 100 строк, числа ≥ 0, первое поле (толщина, длина) > 0 */
function numRows<T>(v: unknown, key: string, fields: readonly string[]): T[] {
  if (!Array.isArray(v) || !v.length || v.length > MAX_ROWS) return bad(key);
  return v.map((r) => {
    if (!isObj(r) || !fields.every((f) => isNum(r[f])) || !((r[fields[0]] as number) > 0)) return bad(key);
    return Object.fromEntries(fields.map((f) => [f, r[f]])) as T;
  });
}

function numMap(v: unknown, key: string): Record<string, number> {
  if (!isObj(v)) return bad(key);
  for (const x of Object.values(v)) if (!isNum(x)) bad(key);
  return { ...(v as Record<string, number>) };
}

const POLICIES: readonly SheetPolicy[] = ['length', 'whole', 'bbox'];
const ROUNDINGS: readonly PieceRounding[] = ['kop', 'rub', 'ten'];
const NUM_KEYS = [
  'bendSetup',
  'gap',
  'margin',
  'bboxWastePct',
  'maxWastePct',
  'maxWasteWholePct',
  'markupPct',
  'vatPct',
  'delivery',
  'priceMaxAgeHours',
] as const;

/** Разбор файла: известные поля проверяются по типам, отсутствующие берутся по умолчанию, лишние отбрасываются */
export function parseSettingsFile(text: string): { settings: Settings; quote: QuoteSettings | null } {
  let j: unknown;
  try {
    j = JSON.parse(text.replace(/^﻿/, ''));
  } catch {
    throw new Error('Файл не в формате JSON');
  }
  if (!isObj(j)) throw new Error('В файле нет расценок');
  const known = Object.keys(DEFAULT_SETTINGS);
  if (!known.some((k) => k in j) && !('quote' in j)) throw new Error('В файле нет расценок');

  const s = structuredClone(DEFAULT_SETTINGS);
  // старые файлы (ставка ₽/м + врезка) — резка остаётся по прайсу
  if ('cutting' in j) s.cutting = normalizeCutRows(j.cutting, DEFAULT_SETTINGS.cutting) ?? s.cutting;
  if ('bending' in j) s.bending = numRows(j.bending, 'bending', ['t', 'perBend']);
  if ('bendLenK' in j) s.bendLenK = numRows(j.bendLenK, 'bendLenK', ['upTo', 'k']);
  for (const k of NUM_KEYS) {
    if (!(k in j)) continue;
    const v = j[k];
    if (!isNum(v)) bad(k);
    s[k] = v as number;
  }
  if ('policy' in j) {
    if (!isObj(j.policy)) bad('policy');
    const p: Record<string, SheetPolicy> = {};
    for (const [id, v] of Object.entries(j.policy as Obj)) {
      if (!POLICIES.includes(v as SheetPolicy)) bad('policy');
      if (MATERIAL_BY_ID.has(id)) p[id] = v as SheetPolicy;
    }
    s.policy = p;
  }
  if ('priceOverride' in j) s.priceOverride = numMap(j.priceOverride, 'priceOverride');
  if ('sheetChoice' in j) {
    if (!isObj(j.sheetChoice) || !Object.values(j.sheetChoice).every((v) => typeof v === 'string')) bad('sheetChoice');
    s.sheetChoice = { ...(j.sheetChoice as Record<string, string>) };
  }
  if ('sheetRules' in j) {
    const v = j.sheetRules;
    const ok =
      Array.isArray(v) &&
      v.length > 0 &&
      v.length <= MAX_ROWS &&
      v.every((r) => isObj(r) && isNum(r.w) && r.w > 0 && (r.l == null || (isNum(r.l) && r.l > 0)) && (r.upTo == null || (isNum(r.upTo) && r.upTo > 0)));
    if (!ok) bad('sheetRules');
    s.sheetRules = normalizeSheetRules(v);
  }
  if ('matK' in j) {
    if (!isObj(j.matK)) bad('matK');
    const m: Settings['matK'] = {};
    for (const [id, v] of Object.entries(j.matK as Obj)) {
      if (!isObj(v) || (v.cutK !== undefined && !isNum(v.cutK)) || (v.bendK !== undefined && !isNum(v.bendK))) bad('matK');
      const k = v as { cutK?: number; bendK?: number };
      m[id] = { ...(k.cutK !== undefined ? { cutK: k.cutK } : {}), ...(k.bendK !== undefined ? { bendK: k.bendK } : {}) };
    }
    s.matK = m;
  }
  if ('extraRates' in j) {
    const v = j.extraRates;
    if (!Array.isArray(v) || v.length > MAX_ROWS) bad('extraRates');
    s.extraRates = (v as unknown[]).map((r): ExtraRate => {
      const ok =
        isObj(r) &&
        typeof r.label === 'string' &&
        typeof r.unit === 'string' &&
        isNum(r.price) &&
        (r.note === undefined || r.note === null || typeof r.note === 'string');
      if (!ok) return bad('extraRates');
      const x = r as { label: string; unit: string; price: number; note?: string | null };
      const label = x.label.trim().slice(0, 200);
      const unit = x.unit.trim().slice(0, 40);
      const note = x.note?.trim().slice(0, 500);
      return note ? { label, unit, price: x.price, note } : { label, unit, price: x.price };
    });
  }

  let quote: QuoteSettings | null = null;
  if ('quote' in j && j.quote != null) {
    if (!isObj(j.quote)) bad('quote');
    const src = j.quote as Obj;
    const q: QuoteSettings = { ...DEFAULT_QUOTE };
    const out = q as unknown as Obj;
    for (const k of Object.keys(DEFAULT_QUOTE)) {
      if (!(k in src)) continue;
      if (typeof src[k] !== typeof out[k]) bad(`quote.${k}`);
      out[k] = src[k];
    }
    if (!ROUNDINGS.includes(q.rounding)) bad('quote.rounding');
    if (!isNum(q.validityDays)) bad('quote.validityDays');
    q.validityDays = Math.min(365, Math.round(q.validityDays));
    quote = q;
  }
  return { settings: s, quote };
}

function download(name: string, text: string) {
  const url = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

/** «Сохранить в файл»: расценки и настройки КП одним файлом */
export function exportSettings(): void {
  const { settings, quote } = getState();
  download(FILE_NAME, JSON.stringify({ ...settings, quote }, null, 2));
}

/** «Загрузить из файла»: сразу применить, в уведомлении — «Вернуть» */
export async function importSettings(file: File): Promise<void> {
  try {
    if (file.size > 1_000_000) throw new Error('Файл больше 1 МБ — это не файл расценок');
    const { settings, quote } = parseSettingsFile(await file.text());
    const prev = getState();
    setSettings(settings);
    if (quote) setQuoteSettings(quote);
    undoToast({
      message: quote ? 'Расценки и настройки КП загружены из файла' : 'Расценки загружены из файла',
      undo: () => {
        setSettings(prev.settings);
        setQuoteSettings(prev.quote);
      },
    });
  } catch (e) {
    toast.error(READ_ERROR, { description: e instanceof Error ? e.message : undefined });
  }
}

// ---------- панель ----------

/** «Сохранено»: расценки и настройки КП пишутся в браузер при каждом изменении — после правки пару секунд подтверждаем это.
 *  Диктору — только «Сохранено» после правки (обратная смена надписи не озвучивается) */
function SaveStatus(): ReactElement {
  const settings = useStore((s) => s.settings);
  const quote = useStore((s) => s.quote);
  const [flash, setFlash] = useState(0);
  const prev = useRef({ settings, quote });
  useEffect(() => {
    if (prev.current.settings === settings && prev.current.quote === quote) return;
    prev.current = { settings, quote };
    setFlash((n) => n + 1);
    const t = setTimeout(() => setFlash(0), 2400);
    return () => clearTimeout(t);
  }, [settings, quote]);
  const saved = flash > 0;
  return (
    <span className="inline-flex h-6 items-center text-xs text-muted-foreground" title="Сохраняется сразу — в этом браузере. Перенести на другой компьютер — «Сохранить в файл».">
      {saved ? (
        <span key={flash} aria-hidden className="inline-flex animate-fade-up items-center gap-1 font-medium text-ok">
          <Check className="size-3.5" />
          Сохранено
        </span>
      ) : (
        <span aria-hidden className="inline-flex items-center gap-1.5">
          <CloudCheck className="size-3.5" />
          <span className="max-sm:hidden">Сохраняется автоматически</span>
          <span className="sm:hidden">Автосохранение</span>
        </span>
      )}
      <span role="status" className="sr-only">
        {saved ? 'Сохранено' : ''}
      </span>
    </span>
  );
}

/** «Как считается»: откуда берутся цены — под спойлером, чтобы шапка панели была в одну строку */
function HowItWorks(): ReactElement {
  return (
    <Collapsible>
      <CollapsibleTrigger asChild>
        <Button type="button" variant="link" size="xs" className="h-auto px-0 text-[13px] text-muted-foreground hover:text-foreground">
          Как считается
          <ChevronDown data-icon="inline-end" className="transition-transform duration-200 group-data-[state=open]/button:rotate-180" />
        </Button>
      </CollapsibleTrigger>
      <CollapsibleContent className="overflow-hidden data-[state=closed]:animate-collapsible-up data-[state=open]:animate-collapsible-down">
        <div className="mt-2 rounded-lg bg-surface px-4 py-3 text-[13px] leading-relaxed text-muted-foreground">
          <Points>
            <li>
              <b>Металл</b> — по ценам mc.ru; как часто их обновлять — на вкладке «КП и цены».
            </li>
            <li>
              <b>Резка</b> — по прайсу лазерной резки: ₽ за метр реза и за врезку.
            </li>
            <li>
              <b>Гибка</b> — по таблице гибки: ₽ за гиб, множитель по длине и наладка.
            </li>
            <li>Расценки входят в анализ ИИ — после правки он будет помечен устаревшим.</li>
            <li>Расценки хранятся в этом браузере: на другой компьютер или коллеге — «Сохранить в файл» и «Загрузить из файла».</li>
          </Points>
        </div>
      </CollapsibleContent>
    </Collapsible>
  );
}

export function SettingsSheet(): ReactElement {
  const sheet = useStore((s) => s.ui.sheet);
  const settings = useStore((s) => s.settings);
  const header = useStore((s) => s.quote.header);
  const open = sheet?.kind === 'settings';
  const tab: SettingsTab = (open ? sheet.tab : null) ?? lastTab;
  const titleRef = useRef<HTMLHeadingElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const stripRef = useRef<HTMLDivElement>(null);
  const opener = useRef<HTMLElement | null>(null);

  useEffect(() => {
    if (!open) return;
    lastTab = tab;
    // на узком экране вкладки прокручиваются: открытая всегда видна (например, «КП и цены» из «Заполнить»)
    const id = requestAnimationFrame(() => {
      const strip = stripRef.current;
      const t = strip?.querySelector<HTMLElement>('[role=tab][data-state=active]');
      if (!strip || !t) return;
      const a = strip.getBoundingClientRect();
      const b = t.getBoundingClientRect();
      // запас больше гаснущего края ленты (слева 20 px, справа 40 px) — вкладка видна целиком
      if (b.left < a.left + 20) strip.scrollLeft += b.left - a.left - 28;
      else if (b.right > a.right - 40) strip.scrollLeft += b.right - a.right + 48;
    });
    return () => cancelAnimationFrame(id);
  }, [open, tab]);

  // «Сбросить» не нужен, если расценки и так по умолчанию
  const isDefault = useMemo(() => JSON.stringify(settings) === JSON.stringify(DEFAULT_SETTINGS), [settings]);

  const onFile = (e: ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    e.target.value = ''; // тот же файл можно выбрать ещё раз
    if (f) void importSettings(f);
  };

  return (
    <Sheet open={open} onOpenChange={(o) => !o && closeSheet()}>
      <SheetContent
        side="right"
        className="gap-0 outline-none data-[side=right]:w-full data-[side=right]:sm:max-w-[760px]"
        // Esc в поле — сначала вернуть значение поля (это делает само поле), панель закрывает следующий Esc
        onEscapeKeyDown={(e) => isEditable(e.target) && e.preventDefault()}
        // щелчок по уведомлению («Вернуть») — не «мимо панели»: панель остаётся открытой
        onInteractOutside={(e) => inToaster(e.detail.originalEvent.target) && e.preventDefault()}
        onOpenAutoFocus={(e) => {
          e.preventDefault();
          opener.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
          // «Шапка КП не заполнена → Заполнить» открывает вкладку «КП и цены»: сразу в поле шапки
          const el = tab === 'quote' && !header ? document.getElementById('set-q-header') : null;
          (el ?? titleRef.current)?.focus();
        }}
        // Radix возвращает фокус только своей кнопке-триггеру, а панель открывают из хранилища — вернуть туда, откуда открыли
        onCloseAutoFocus={(e) => {
          e.preventDefault();
          if (opener.current?.isConnected) opener.current.focus({ preventScroll: true });
          opener.current = null;
        }}
      >
        <SheetHeader className="gap-1 px-5 pt-5 pb-4 pr-14">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5">
            <SheetTitle ref={titleRef} tabIndex={-1} className="text-lg font-semibold outline-none">
              Расценки
            </SheetTitle>
            <SaveStatus />
          </div>
          <SheetDescription className="text-pretty">Все цены — с НДС. Правьте под своего подрядчика: изменения сразу входят в расчёт.</SheetDescription>
          <HowItWorks />
        </SheetHeader>

        <Tabs value={tab} onValueChange={(v) => openSheet({ kind: 'settings', tab: v as SettingsTab })} className="min-h-0 flex-1 gap-0">
          {/* вкладки-подчёркивания на линии раздела; на узком экране лента прокручивается вбок (край гаснет — видно, что есть ещё) */}
          <div className="border-b">
            <div
              ref={stripRef}
              className="overflow-x-auto px-5 [scrollbar-width:none] max-sm:[mask-image:linear-gradient(to_right,transparent,#000_1.25rem,#000_calc(100%-2.5rem),transparent)] [&::-webkit-scrollbar]:hidden"
            >
              {/* на сенсорном экране вкладки выше (под палец); высота списка задана через group-вариант — перебить можно только так */}
              <TabsList variant="line" aria-label="Разделы расценок" className="gap-5 group-data-horizontal/tabs:h-10 pointer-coarse:h-11!">
                {TABS.map(([v, label]) => (
                  <TabsTrigger key={v} value={v} className="flex-none px-0.5 group-data-horizontal/tabs:after:bottom-[-4px]">
                    {label}
                  </TabsTrigger>
                ))}
              </TabsList>
            </div>
          </div>
          {/* отступ сверху — у вкладки, а не у прокрутки: иначе липкая шапка таблицы встаёт на 20 px ниже края */}
          <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 pb-10">
            <TabsContent value="cut" className="focus-ring animate-fade-up rounded-sm pt-5">
              <CuttingTab />
            </TabsContent>
            <TabsContent value="bend" className="focus-ring animate-fade-up rounded-sm pt-5">
              <BendingTab />
            </TabsContent>
            <TabsContent value="mat" className="focus-ring animate-fade-up rounded-sm pt-5">
              <MaterialsTab />
            </TabsContent>
            <TabsContent value="nest" className="focus-ring animate-fade-up rounded-sm pt-5">
              <NestingTab />
            </TabsContent>
            <TabsContent value="extra" className="focus-ring animate-fade-up rounded-sm pt-5">
              <ExtraOpsTab />
            </TabsContent>
            <TabsContent value="quote" className="focus-ring animate-fade-up rounded-sm pt-5">
              <QuoteSettingsTab />
            </TabsContent>
          </div>
        </Tabs>

        <SheetFooter className="mt-0 flex-row items-center gap-2 border-t px-5 py-3">
          {/* файлы слева, «Сбросить» справа — отдельно от них (меняет все расценки; в уведомлении есть «Вернуть»);
              на телефоне у файлов только значки (подпись — для чтения с экрана) */}
          <div role="group" aria-label="Файл расценок" className="flex items-center gap-2">
            <Button type="button" variant="outline" onClick={exportSettings} title="Сохранить расценки и настройки КП в файл" className="max-sm:px-2 pointer-coarse:h-9">
              <Download data-icon="inline-start" />
              <span className="max-sm:sr-only">Сохранить в файл</span>
            </Button>
            <Button
              type="button"
              variant="outline"
              onClick={() => fileRef.current?.click()}
              title="Загрузить расценки из файла (можно вернуть)"
              className="max-sm:px-2 pointer-coarse:h-9"
            >
              <Upload data-icon="inline-start" />
              <span className="max-sm:sr-only">Загрузить из файла</span>
            </Button>
          </div>
          <Button
            type="button"
            variant="ghost"
            onClick={resetSettings}
            disabled={isDefault}
            title={isDefault ? 'Расценки и так по умолчанию' : 'Вернуть расценки по умолчанию; настройки КП останутся'}
            className="ms-auto text-destructive hover:bg-destructive/10 hover:text-destructive pointer-coarse:h-9"
          >
            <RotateCcw data-icon="inline-start" />
            Сбросить
          </Button>
          <input ref={fileRef} type="file" accept=".json,application/json" hidden tabIndex={-1} onChange={onFile} />
        </SheetFooter>
        {/* Модальная панель выключает щелчки вне себя (body pointer-events: none) — и уведомления тоже.
            Пока панель открыта, уведомления остаются нажимаемыми, иначе «Вернуть» после «Сбросить» не работает. */}
        <style>{'[data-sonner-toast] { pointer-events: auto; }'}</style>
      </SheetContent>
    </Sheet>
  );
}
