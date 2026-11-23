// Шапка (ui-spec §2.2). Слева — марка, название заказа (как заголовок документа) и этапы; справа — «История», «Задачи»,
// «Расценки», «Добавить», «Скопировать для клиента», печать КП, «Ещё». На пустом экране копирования и печати нет —
// отправлять ещё нечего. Место в первую очередь — названию заказа: этапы в строке — от 1280 px (уже — второй
// строкой), полная подпись «Скопировать для клиента» — от 1536 px, подписи разделов — от 1680 px (ниже — значки
// с подсказками). Телефон (< 768 px): знак, название, «+» и «Ещё» (в нём же копирование, печать, расценки).
// Высота шапки → --header-h (по ней липнут полоса итогов и вкладки).
import { useEffect, useRef, type ReactElement } from 'react';
import { cn } from '@/lib/utils.ts';
import { Button } from '@/components/ui/button.tsx';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuShortcut,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu.tsx';
import { Input } from '@/components/ui/input.tsx';
import { Kbd } from '@/components/ui/kbd.tsx';
import { useTheme, type Theme } from '@/components/ui/theme.ts';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip.tsx';
import { BrandLockup, BrandMark } from '@/components/common/BrandMark.tsx';
import { Copy, Ellipsis, FilePlus2, FileSpreadsheet, History, Printer, SlidersHorizontal } from '@/components/common/icons.ts';
import { CopyButton } from '@/components/quote/CopyButton.tsx';
import { useMediaQuery } from '@/hooks/useMediaQuery.ts';
import type { Order } from '@/order.ts';
import { openDialog, openSheet, setTitle } from '@/store/actions.ts';
import { startNewOrder } from '@/store/pipelineActions.ts';
import { copyForClient, downloadInternalCsv, printClient, printInternal } from '@/store/quoteActions.ts';
import { useStore } from '@/store/store.ts';
import type { AppState } from '@/store/types.ts';
import { FileText, Keyboard, LogOut, SquareKanban, SunMoon } from 'lucide-react';
import { logout } from '@/history/api.ts';
import { openHistory } from '@/store/historyActions.ts';
import { goTasks } from '@/tasks/store.ts';
import { AddFilesMenu } from './AddFilesMenu.tsx';
import { FilePickers } from './FilePickers.tsx';
import { StagePills } from './StagePills.tsx';
import { MOD } from './useShortcuts.ts';

/** Марка: от 1280 px — знак и «Расчёт деталей», уже — только знак */
export function Brand(): ReactElement {
  return (
    <>
      <BrandLockup className="max-xl:hidden" />
      <BrandMark className="xl:hidden" />
    </>
  );
}

/** Кнопка с подсказкой; недоступная — подсказка «Нет позиций» (на обёртке: у disabled нет событий мыши) */
function Hinted({ hint, disabled, children }: { hint: ReactElement | string; disabled?: boolean; children: ReactElement }): ReactElement {
  return (
    <Tooltip>
      <TooltipTrigger asChild>{disabled ? <span className="inline-flex" tabIndex={0}>{children}</span> : children}</TooltipTrigger>
      <TooltipContent>{disabled ? 'Нет позиций' : hint}</TooltipContent>
    </Tooltip>
  );
}

const THEMES: { id: Theme; label: string }[] = [
  { id: 'light', label: 'Светлая' },
  { id: 'dark', label: 'Тёмная' },
  { id: 'system', label: 'Как в системе' },
];

/** В заказе ничего нет: ни позиций, ни документов, ни заявки, ни названия — «Новый заказ» не нужен */
const blankOrder = (o: Order): boolean => !o.positions.length && !(o.documents ?? []).length && !(o.request ?? '').trim() && !o.title.trim();

/** История — только с сервером (в статической версии её нет) */
const historyEnabled = (s: AppState): boolean => s.prices.live && s.history.available !== false;
/** Доска задач — тоже только с сервером */
const tasksEnabled = (s: AppState): boolean => s.prices.live;

const TITLE_PLACEHOLDER = 'Новый заказ — название или клиент';
// одинаковый шрифт и отступы у поля и у невидимой копии текста, по которой поле берёт ширину
const TITLE_TEXT = 'px-2.5 text-base font-semibold tracking-[-0.01em] md:text-[0.9375rem]';

/** Название заказа — как заголовок документа: без рамки, пока не навели или не начали править; ширина — по тексту.
 *  Enter — готово, Esc — вернуть, как было до правки. */
function OrderTitle({ className }: { className?: string }): ReactElement {
  const title = useStore((s) => s.order.title);
  const before = useRef(title);
  return (
    <div className={cn('grid min-w-0 grid-cols-[minmax(0,max-content)] items-center', className)}>
      <span aria-hidden className={cn('invisible col-start-1 row-start-1 overflow-hidden whitespace-pre', TITLE_TEXT)}>
        {title || TITLE_PLACEHOLDER}
      </span>
      <Input
        value={title}
        size={1}
        onChange={(e) => setTitle(e.target.value)}
        onFocus={(e) => {
          before.current = e.currentTarget.value;
        }}
        onKeyDown={(e) => {
          if (e.nativeEvent.isComposing) return;
          if (e.key === 'Enter') {
            e.preventDefault();
            e.currentTarget.blur();
          } else if (e.key === 'Escape') {
            e.preventDefault();
            setTitle(before.current);
            e.currentTarget.blur();
          }
        }}
        placeholder={TITLE_PLACEHOLDER}
        title={title || undefined} // длинное название обрезано — целиком в подсказке
        aria-label="Название заказа или клиента"
        spellCheck={false}
        autoComplete="off"
        className={cn(
          'col-start-1 row-start-1 h-8 truncate border-transparent bg-transparent text-foreground shadow-none',
          'placeholder:font-normal placeholder:text-muted-foreground/80 hover:border-transparent hover:bg-foreground/[0.045]',
          'focus-visible:bg-card focus-visible:shadow-xs dark:bg-transparent dark:hover:bg-foreground/[0.06] dark:focus-visible:bg-input/20',
          TITLE_TEXT,
        )}
      />
    </div>
  );
}

/** Косая черта между маркой и названием: «Расчёт деталей / Заказ» */
function Slash(): ReactElement {
  return (
    <svg aria-hidden width="14" height="24" viewBox="0 0 14 24" className="shrink-0 text-foreground/15">
      <path d="M10 4 4 20" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
    </svg>
  );
}

/** Раздел в шапке (история, задачи, расценки): значок, подпись — от 1680 px, ниже — только в подсказке */
function NavButton({ text, label, hint, icon, onClick }: { text: string; label: string; hint: string; icon: ReactElement; onClick: () => void }): ReactElement {
  return (
    <Hinted hint={hint}>
      <Button variant="ghost" aria-label={label} onClick={onClick} className="shrink-0 text-foreground/70 max-[1680px]:size-8 max-[1680px]:px-0">
        {icon}
        <span className="max-[1680px]:sr-only">{text}</span>
      </Button>
    </Hinted>
  );
}

function MoreMenu({ compact }: { compact: boolean }): ReactElement {
  const empty = useStore((s) => !s.order.positions.length);
  const blank = useStore((s) => blankOrder(s.order));
  const auth = useStore((s) => s.history.auth.enabled);
  const historyOn = useStore(historyEnabled);
  const tasksOn = useStore(tasksEnabled);
  const { theme, setTheme } = useTheme();
  return (
    <DropdownMenu>
      <Tooltip>
        <TooltipTrigger asChild>
          <DropdownMenuTrigger asChild>
            <Button variant="ghost" size="icon" aria-label="Ещё" className="text-foreground/70 max-md:size-9">
              <Ellipsis />
            </Button>
          </DropdownMenuTrigger>
        </TooltipTrigger>
        <TooltipContent>Ещё</TooltipContent>
      </Tooltip>
      <DropdownMenuContent align="end" className="w-auto min-w-64">
        {compact && (
          <>
            <DropdownMenuItem disabled={empty} onSelect={() => void copyForClient()}>
              <Copy aria-hidden />
              Скопировать для клиента
            </DropdownMenuItem>
            <DropdownMenuItem disabled={empty} onSelect={() => printClient()}>
              <Printer aria-hidden />
              Печать КП
            </DropdownMenuItem>
            <DropdownMenuItem onSelect={() => openSheet({ kind: 'settings' })}>
              <SlidersHorizontal aria-hidden />
              Расценки
            </DropdownMenuItem>
            {historyOn && (
              <DropdownMenuItem onSelect={() => openHistory()}>
                <History aria-hidden />
                История заказов
              </DropdownMenuItem>
            )}
            {tasksOn && (
              <DropdownMenuItem onSelect={() => goTasks()}>
                <SquareKanban aria-hidden />
                Задачи и доработки
              </DropdownMenuItem>
            )}
            <DropdownMenuSeparator />
          </>
        )}
        <DropdownMenuItem disabled={empty} onSelect={() => printInternal()}>
          <Printer aria-hidden />
          Печать расчёта (внутр.)
          {empty && <DropdownMenuShortcut className="tracking-normal">нет позиций</DropdownMenuShortcut>}
        </DropdownMenuItem>
        <DropdownMenuItem disabled={empty} onSelect={() => downloadInternalCsv()}>
          <FileSpreadsheet aria-hidden />
          Excel: внутренний расчёт
          {empty && <DropdownMenuShortcut className="tracking-normal">нет позиций</DropdownMenuShortcut>}
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuItem onSelect={() => openSheet({ kind: 'request' })}>
          <FileText aria-hidden />
          Заявка и документы
        </DropdownMenuItem>
        <DropdownMenuItem onSelect={() => openDialog({ kind: 'shortcuts' })}>
          <Keyboard aria-hidden />
          Горячие клавиши
          <DropdownMenuShortcut>
            <Kbd>?</Kbd>
          </DropdownMenuShortcut>
        </DropdownMenuItem>
        <DropdownMenuSub>
          <DropdownMenuSubTrigger>
            <SunMoon aria-hidden />
            Тема
          </DropdownMenuSubTrigger>
          <DropdownMenuSubContent>
            <DropdownMenuRadioGroup value={theme} onValueChange={(v) => setTheme(v as Theme)}>
              {THEMES.map((t) => (
                <DropdownMenuRadioItem key={t.id} value={t.id}>
                  {t.label}
                </DropdownMenuRadioItem>
              ))}
            </DropdownMenuRadioGroup>
          </DropdownMenuSubContent>
        </DropdownMenuSub>
        <DropdownMenuSeparator />
        <DropdownMenuItem disabled={blank} onSelect={startNewOrder}>
          <FilePlus2 aria-hidden />
          Новый заказ
        </DropdownMenuItem>
        {auth && (
          <>
            <DropdownMenuSeparator />
            <DropdownMenuItem onSelect={() => void logout()}>
              <LogOut aria-hidden />
              Выйти
              <DropdownMenuShortcut className="tracking-normal">пароль спросим снова</DropdownMenuShortcut>
            </DropdownMenuItem>
          </>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

export function Header(): ReactElement {
  const empty = useStore((s) => !s.order.positions.length);
  // пустой экран: нечего копировать и печатать — этих кнопок нет совсем, а не серые
  const idle = useStore((s) => !s.order.positions.length && !s.pipeline.processing);
  const pills = useStore((s) => s.pipeline.processing || s.order.positions.length > 0);
  const historyOn = useStore(historyEnabled);
  const tasksOn = useStore(tasksEnabled);
  const compact = !useMediaQuery('(min-width: 768px)');
  const lg = useMediaQuery('(min-width: 1024px)');
  const roomy = useMediaQuery('(min-width: 1280px)'); // этапы — в строке с названием
  const wide = useMediaQuery('(min-width: 1536px)'); // «Скопировать для клиента» — полной подписью
  const ref = useRef<HTMLElement>(null);

  // высота шапки (со второй строкой этапов — выше) → --header-h для липкой полосы итогов и вкладок
  useEffect(() => {
    const el = ref.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const root = document.documentElement;
    const ro = new ResizeObserver(() => root.style.setProperty('--header-h', `${el.offsetHeight}px`));
    ro.observe(el);
    return () => {
      ro.disconnect();
      root.style.removeProperty('--header-h');
    };
  }, []);

  return (
    <header
      ref={ref}
      className="sticky top-0 z-40 border-b border-foreground/[0.07] bg-background/80 backdrop-blur-md backdrop-saturate-150 supports-backdrop-filter:bg-background/70"
    >
      <div className="flex h-14 items-center gap-3 px-4 lg:px-6">
        <div className="flex min-w-0 flex-1 items-center gap-1.5 md:gap-2">
          {compact ? <BrandMark size={24} className="mr-0.5" /> : <Brand />}
          {!compact && <Slash />}
          <OrderTitle className={cn(compact ? 'flex-1' : 'max-w-[min(30rem,34vw)]')} />
          {roomy && <StagePills className="ml-1 shrink-0" />}
        </div>
        <div className="flex shrink-0 items-center gap-1">
          {compact ? (
            <AddFilesMenu compact className="size-9" />
          ) : (
            <>
              <div className="flex items-center gap-0.5">
                {historyOn && (
                  <NavButton
                    text="История"
                    label="История заказов"
                    hint="История заказов: прошлые расчёты и счета цехов"
                    icon={<History data-icon="inline-start" />}
                    onClick={() => openHistory()}
                  />
                )}
                {tasksOn && (
                  <NavButton
                    text="Задачи"
                    label="Задачи и доработки"
                    hint="Задачи и доработки сервиса: доска для людей и ИИ-агентов"
                    icon={<SquareKanban data-icon="inline-start" />}
                    onClick={() => goTasks()}
                  />
                )}
                <NavButton
                  text="Расценки"
                  label="Расценки"
                  hint="Расценки: резка, гибка, материалы, КП"
                  icon={<SlidersHorizontal data-icon="inline-start" />}
                  onClick={() => openSheet({ kind: 'settings' })}
                />
              </div>
              <div className="ml-2 flex items-center gap-2">
                <AddFilesMenu />
                {!idle && <CopyButton compact={wide ? 'full' : lg ? 'short' : 'icon'} className="shrink-0" />}
              </div>
              {!idle && (
                <Hinted
                  disabled={empty}
                  hint={
                    <>
                      Печать КП <Kbd>{MOD} P</Kbd>
                    </>
                  }
                >
                  <Button
                    variant="ghost"
                    size="icon"
                    aria-label={`Печать КП (${MOD}+P)`}
                    disabled={empty}
                    onClick={() => printClient()}
                    className="ml-1 text-foreground/70"
                  >
                    <Printer />
                  </Button>
                </Hinted>
              )}
            </>
          )}
          <MoreMenu compact={compact} />
        </div>
        <FilePickers />
      </div>
      {!roomy && pills && <StagePills className="mx-4 mb-2 w-fit max-w-[calc(100%-2rem)] overflow-x-auto" />}
    </header>
  );
}
