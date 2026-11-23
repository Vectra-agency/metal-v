// Общее для вкладок «Расценок»: ключи строк таблиц, правка строк, текстовое поле с черновиком,
// таблица расценок (липкая шапка, кнопки строки, «Добавить…»), раздел с заголовком и «Подробнее»,
// список настроек (подпись слева, поле справа) и фокус после добавления/удаления строки.
import { useEffect, useId, useRef, useState, type ChangeEvent, type KeyboardEvent, type ReactElement, type ReactNode } from 'react';
import { ChevronDown, Info, Plus } from 'lucide-react';
import { cn } from '@/lib/utils.ts';
import { Button } from '@/components/ui/button.tsx';
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@/components/ui/collapsible.tsx';
import { Input } from '@/components/ui/input.tsx';
import { Textarea } from '@/components/ui/textarea.tsx';
import { focusNav } from '@/components/common/dom.ts';
import { QUIET_CLASS } from '@/components/common/guessed.tsx';
import { X } from '@/components/common/icons.ts';
import { NumInput, type NumInputProps } from '@/components/common/NumInput.tsx';

/** Больше строк сервер ИИ не примет (rates.* ≤ 100) */
export const MAX_ROWS = 100;

// ---------- строки таблиц ----------

// у строк расценок нет id: ключ по ссылке на объект, правка строки переносит ключ на новый объект
const keys = new WeakMap<object, string>();
let seq = 0;

export function rowKey(o: object): string {
  let k = keys.get(o);
  if (!k) {
    k = `row${++seq}`;
    keys.set(o, k);
  }
  return k;
}

/** Строка i с правкой (тот же ключ — поле под фокусом не пересоздаётся) */
export function patchRow<T extends object>(rows: readonly T[], i: number, patch: Partial<T>): T[] {
  return rows.map((r, j) => {
    if (j !== i) return r;
    const next = { ...r, ...patch };
    keys.set(next, rowKey(r));
    return next;
  });
}

export const removeRow = <T,>(rows: readonly T[], i: number): T[] => rows.filter((_, j) => j !== i);

/** По возрастанию ключа (толщина, длина): таблица читается так же, как её читает расчёт (интерполяция по порядку) */
export const sortRows = <T,>(rows: readonly T[], by: (r: T) => number): T[] => rows.slice().sort((a, b) => by(a) - by(b));

export function moveRow<T>(rows: readonly T[], i: number, d: -1 | 1): T[] {
  const j = i + d;
  if (j < 0 || j >= rows.length) return rows.slice();
  const next = rows.slice();
  [next[i], next[j]] = [next[j], next[i]];
  return next;
}

/** Фокус после перерисовки: добавили строку — её первое поле; удалили — соседняя кнопка удаления или «Добавить…» */
export function useRowFocus() {
  const ref = useRef<HTMLDivElement>(null);
  const afterDelete = (i: number) =>
    requestAnimationFrame(() => {
      const root = ref.current;
      if (!root) return;
      const del = root.querySelectorAll<HTMLButtonElement>('[data-row-del]:not(:disabled)');
      (del[Math.min(i, del.length - 1)] ?? root.querySelector<HTMLElement>('[data-row-add]'))?.focus();
    });
  const afterAdd = (col: string, row: number) => requestAnimationFrame(() => focusNav(col, row));
  return { ref, afterDelete, afterAdd };
}

// ---------- таблица ----------

/** Таблица в карточке. Шапка липкая: прокручивается панель, а карточка обрезает углы через overflow-clip — он, в отличие
 *  от overflow-hidden, не мешает sticky. На узком экране таблица, которой не хватает ширины (minWidth — широкая),
 *  прокручивается вбок внутри карточки (шапка тогда не липнет — прокрутка у карточки, а не у панели) */
export function RateTable({ minWidth, fixed, footer, children }: { minWidth?: number; fixed?: boolean; footer?: ReactNode; children: ReactNode }): ReactElement {
  return (
    <div className="surface-card w-full max-md:overflow-x-auto md:overflow-clip">
      <table data-slot="table" className={cn('w-full caption-bottom text-[13px]', fixed && 'table-fixed')} style={minWidth ? { minWidth } : undefined}>
        {children}
      </table>
      {footer}
    </div>
  );
}

/** Шапка: липкая, на своём фоне; линия снизу — тенью (рамка sticky-строки в таблице с border-collapse уезжает вместе с телом) */
export const THEAD = 'sticky top-0 z-10 bg-surface [&_tr]:border-0 [&_th]:shadow-[inset_0_-1px_0_var(--border)]';
/** Строка: наведение показывает рамки тихих полей и кнопки строки (group/row) */
export const ROW = 'group/row';
/** Классы плотной таблицы расценок: TH — заголовок (отступ — как у текста в тихом поле), TD — ячейка с полем,
 *  TDN — ячейка с числом под правым заголовком (поле прижато вправо) */
export const TH = 'h-9 px-3 text-xs font-medium text-muted-foreground';
export const TD = 'px-1.5 py-1';
export const TDN = 'px-1.5 py-1 text-right';
/** Ключ строки (толщина, длина) — по левому краю, под своим заголовком */
export const KEY = 'text-left';
/** Первая колонка широкой таблицы на узком экране стоит на месте, пока таблица прокручивается вбок (линия справа — граница) */
export const STICKY_TD = 'max-md:sticky max-md:left-0 max-md:z-[1] max-md:bg-card max-md:shadow-[inset_-1px_0_0_var(--border)]';
export const STICKY_TH = 'max-md:sticky max-md:left-0 max-md:z-[1] max-md:shadow-[inset_0_-1px_0_var(--border),inset_-1px_0_0_var(--border)]!';

/** Кнопки строки (удалить, переставить) проявляются при наведении на строку и при фокусе в ней; на сенсорном экране видны всегда */
export const ROW_TOOL = 'opacity-0 transition-opacity duration-150 group-hover/row:opacity-100 group-focus-within/row:opacity-100 focus-visible:opacity-100 pointer-coarse:opacity-100';

export function RowDelete({ onClick, disabled }: { onClick: () => void; disabled?: boolean }): ReactElement {
  return (
    <Button
      type="button"
      variant="ghost"
      size="icon-xs"
      aria-label="Удалить строку"
      title={disabled ? 'Нужна хотя бы одна строка' : 'Удалить строку'}
      data-row-del=""
      disabled={disabled}
      onClick={onClick}
      // единственную строку удалить нельзя — кнопка почти не видна даже при наведении
      className={cn('text-muted-foreground hover:bg-destructive/10 hover:text-destructive pointer-coarse:size-9', ROW_TOOL, 'disabled:opacity-0 group-hover/row:disabled:opacity-30')}
    >
      <X />
    </Button>
  );
}

/** «Добавить толщину» / «Добавить операцию» — последняя строка карточки таблицы, во всю ширину */
export function AddRow({ onClick, disabled, children }: { onClick: () => void; disabled?: boolean; children: ReactNode }): ReactElement {
  return (
    <button
      type="button"
      data-row-add=""
      disabled={disabled}
      title={disabled ? `Не больше ${MAX_ROWS} строк` : undefined}
      onClick={onClick}
      className="flex h-9 w-full items-center gap-2 border-t px-3 text-[13px] font-medium text-muted-foreground transition-colors outline-none hover:bg-muted/45 hover:text-foreground focus-visible:bg-muted/45 focus-visible:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset disabled:pointer-events-none disabled:opacity-50 pointer-coarse:h-11"
    >
      <Plus aria-hidden className="size-3.5" />
      {children}
    </button>
  );
}

// ---------- раздел ----------

/** Раздел вкладки: заголовок, строка пояснения, справа — действия и «Подробнее» (длинное пояснение под спойлером:
 *  вкладка начинается с таблицы, а не с абзаца текста) */
export function Section(props: {
  title: ReactNode;
  id?: string; // id заголовка — на него ссылаются aria-labelledby
  description?: ReactNode;
  details?: ReactNode;
  actions?: ReactNode;
  children?: ReactNode;
  className?: string;
}): ReactElement {
  const { title, description, details, actions, children, className } = props;
  const autoId = useId();
  const id = props.id ?? autoId;
  const [open, setOpen] = useState(false);
  return (
    <Collapsible asChild open={open} onOpenChange={setOpen}>
      <section aria-labelledby={id} className={cn('flex min-w-0 flex-col gap-3', className)}>
        <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-2">
          <div className="flex min-w-0 flex-1 basis-60 flex-col gap-1">
            <h3 id={id} className="text-base leading-snug font-semibold tracking-tight">
              {title}
            </h3>
            {description && <p className="text-[13px] leading-normal text-pretty text-muted-foreground">{description}</p>}
          </div>
          {(details || actions) && (
            <div className="flex flex-wrap items-center gap-1.5">
              {details && (
                <CollapsibleTrigger asChild>
                  <Button type="button" variant="ghost" size="sm" className="text-muted-foreground pointer-coarse:h-9">
                    <Info data-icon="inline-start" />
                    Подробнее
                    <ChevronDown data-icon="inline-end" className="transition-transform duration-200 group-data-[state=open]/button:rotate-180" />
                  </Button>
                </CollapsibleTrigger>
              )}
              {actions}
            </div>
          )}
        </div>
        {details && (
          <CollapsibleContent className="overflow-hidden data-[state=closed]:animate-collapsible-up data-[state=open]:animate-collapsible-down">
            <div className="rounded-lg bg-surface px-4 py-3 text-[13px] leading-relaxed text-pretty text-muted-foreground">{details}</div>
          </CollapsibleContent>
        )}
        {children}
      </section>
    </Collapsible>
  );
}

/** Пункты пояснения «Подробнее» / «Как считается» */
export function Points({ children }: { children: ReactNode }): ReactElement {
  return <ul className="flex list-disc flex-col gap-1 pl-4 marker:text-muted-foreground/50 [&_b]:font-medium [&_b]:text-foreground">{children}</ul>;
}

// ---------- список настроек ----------

/** Карточка со строками настроек: подпись и пояснение слева, поле справа, строки разделены линией */
export function FieldList({ children }: { children: ReactNode }): ReactElement {
  return <div className="surface-card divide-y">{children}</div>;
}

const ROW_GRID = 'grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-6 gap-y-0.5 px-4 py-3';

/** Строка настроек с любым полем справа (переключатель, выбор); поле — по центру подписи с пояснением */
export function FieldRow({ label, hint, labelId, children }: { label: ReactNode; hint?: ReactNode; labelId?: string; children: ReactNode }): ReactElement {
  return (
    <div className={ROW_GRID}>
      <span id={labelId} className="text-sm leading-snug font-medium">
        {label}
      </span>
      <div className={cn('flex items-center justify-end', hint && 'row-span-2')}>{children}</div>
      {hint && <span className="text-xs leading-normal text-pretty text-muted-foreground">{hint}</span>}
    </div>
  );
}

/** Числовое поле строкой настроек; щелчок по подписи ставит курсор в поле. ariaLabel — имя поля для чтения с экрана,
 *  если подписи мало (единица в нём: «…, ч») */
export function NumField({ label, hint, ariaLabel, ...num }: { label: string; hint?: ReactNode; ariaLabel?: string } & Omit<NumInputProps, 'aria-label'>): ReactElement {
  return (
    <label className={ROW_GRID}>
      <span className="text-sm leading-snug font-medium">{label}</span>
      <NumInput aria-label={ariaLabel ?? label} {...num} className={cn('w-28', hint && 'row-span-2', num.className)} />
      {hint && <span className="text-xs leading-normal text-pretty text-muted-foreground">{hint}</span>}
    </label>
  );
}

// ---------- поля ----------

export interface TextFieldProps {
  value: string;
  onCommit: (v: string) => void;
  id?: string;
  'aria-label'?: string;
  'aria-describedby'?: string;
  placeholder?: string;
  maxLength?: number;
  multiline?: boolean; // Textarea: Enter — новая строка, Ctrl/⌘+Enter — применить
  size?: 'sm' | 'default'; // sm — h-7, 13 px (таблицы)
  quiet?: boolean; // тихое поле таблицы (рамка — при наведении на строку и в фокусе)
  invalid?: boolean;
  navCol?: string; // Enter → то же поле следующей строки
  navRow?: number;
  className?: string;
}

/** Текст применяется при уходе из поля и по Enter (не на каждую букву: расценки пересчитывают заказ); Esc — вернуть как было */
export function TextField(props: TextFieldProps): ReactElement {
  const { value, onCommit, multiline, size = 'default', quiet, invalid, navCol, navRow, className } = props;
  const [draft, setDraftState] = useState<string | null>(null);
  const draftRef = useRef<string | null>(null);
  const setDraft = (v: string | null) => {
    draftRef.current = v;
    setDraftState(v);
  };
  const latest = useRef({ value, onCommit });
  latest.current = { value, onCommit };

  const commit = () => {
    const d = draftRef.current;
    if (d == null) return;
    setDraft(null);
    const v = d.trim();
    if (v !== latest.current.value) latest.current.onCommit(v);
  };

  // панель закрыли, пока поле под фокусом (blur при размонтировании не приходит)
  useEffect(
    () => () => {
      const d = draftRef.current;
      draftRef.current = null;
      if (d != null && d.trim() !== latest.current.value) latest.current.onCommit(d.trim());
    },
    [],
  );

  const onKeyDown = (e: KeyboardEvent<HTMLInputElement | HTMLTextAreaElement>) => {
    if (e.key === 'Escape') {
      setDraft(null);
      e.currentTarget.blur();
    } else if (e.key === 'Enter' && (!multiline || e.ctrlKey || e.metaKey)) {
      e.preventDefault();
      commit();
      if (navCol == null || navRow == null || !focusNav(navCol, navRow + 1)) e.currentTarget.blur();
    }
  };

  const showInvalid = invalid && draft == null; // пока пишут — без красной рамки
  const common = {
    id: props.id,
    value: draft ?? value,
    placeholder: props.placeholder,
    maxLength: props.maxLength,
    title: size === 'sm' && value ? value : undefined, // в узкой ячейке текст обрезан — полностью в подсказке
    'aria-label': props['aria-label'],
    'aria-describedby': props['aria-describedby'],
    'aria-invalid': showInvalid || undefined,
    'data-nav-col': navCol,
    'data-nav-row': navRow,
    onFocus: () => setDraft(value),
    onChange: (e: ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => setDraft(e.target.value),
    onBlur: commit,
    onKeyDown,
  };
  if (multiline) return <Textarea {...common} className={cn('min-h-20 resize-y', className)} />;
  return (
    <Input
      {...common}
      autoComplete="off"
      className={cn(
        'pointer-coarse:h-9',
        size === 'sm' && 'h-7 rounded-[min(var(--radius-md),10px)] px-2 text-[13px] md:text-[13px]',
        quiet && 'px-1.5', // текст тихого поля — на одной линии с заголовком колонки
        // пустое обязательное поле тихим не бывает: красная рамка видна сразу
        quiet && !showInvalid && QUIET_CLASS,
        className,
      )}
    />
  );
}
