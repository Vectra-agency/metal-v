// Пустой экран (ui-spec §2.4): зона загрузки, «Заявка клиента», как устроен расчёт (три шага), состояние сервисов
// (цены, ИИ). После разбора без чертежей (projects/1) — сверху пояснение: что прочитано и что пропущено.
import { useMemo, type MouseEvent, type ReactElement, type ReactNode } from 'react';
import { ArrowRight, ArrowUp, ListChecks, Send, Upload } from 'lucide-react';
import { cn } from '@/lib/utils.ts';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert.tsx';
import { Badge } from '@/components/ui/badge.tsx';
import { Button } from '@/components/ui/button.tsx';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card.tsx';
import { Empty, EmptyContent, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from '@/components/ui/empty.tsx';
import { Kbd } from '@/components/ui/kbd.tsx';
import { Textarea } from '@/components/ui/textarea.tsx';
import { CircleX, FileUp, FolderUp, Info, Pencil, Sparkles, TriangleAlert } from '@/components/common/icons.ts';
import { AI_LIMITS } from '@/core/ai.ts';
import { dateDay, dateShort, n0 } from '@/format.ts';
import type { JournalEntry } from '@/order.ts';
import { openDialog } from '@/store/actions.ts';
import { setRequest } from '@/store/pipelineActions.ts';
import { useStore } from '@/store/store.ts';
import { openFilePicker, openFolderPicker } from './FilePickers.tsx';
import { MOD } from './useShortcuts.ts';

const SHOWN = 8;

export function JournalIcon({ level, className }: { level: JournalEntry['level']; className?: string }): ReactElement {
  const cls = cn('mt-0.5 size-3.5 shrink-0', className);
  if (level === 'error') return <CircleX aria-label="ошибка" className={cn(cls, 'text-danger')} />;
  if (level === 'warn') return <TriangleAlert aria-label="внимание" className={cn(cls, 'text-warn')} />;
  return <Info aria-label="для сведения" className={cn(cls, 'text-muted-foreground')} />;
}

/** Разбор не нашёл чертежей: что прочитано и что пропущено (журнал последнего разбора) */
function NoDrawingsAlert(): ReactElement | null {
  const show = useStore((s) => s.pipeline.emptyResult);
  const journal = useStore((s) => s.order.journal);
  const from = useStore((s) => s.pipeline.stages.files.startedAt);
  const docs = useStore((s) => (s.order.documents ?? []).length);
  const entries = useMemo(() => (journal ?? []).filter((e) => from == null || Date.parse(e.at) >= from), [journal, from]);
  if (!show) return null;
  const rest = entries.length - SHOWN;
  return (
    <Alert className="mb-5 border-warn/40 bg-warn-soft px-4 py-3 shadow-xs">
      <TriangleAlert className="text-warn" />
      <AlertTitle className="font-semibold">В файлах не нашлось чертежей</AlertTitle>
      <AlertDescription className="text-foreground/80">
        <ul className="mt-1.5 flex flex-col gap-1">
          {entries.slice(0, SHOWN).map((e, i) => (
            <li key={i} className="flex items-start gap-1.5">
              <JournalIcon level={e.level} />
              <span>{e.text}</span>
            </li>
          ))}
          {rest > 0 && <li className="text-muted-foreground">… ещё {rest}</li>}
        </ul>
        {docs > 0 && <p className="mt-2">Документы сохранены — их увидит ИИ, когда добавите чертежи.</p>}
      </AlertDescription>
    </Alert>
  );
}

/** Лист в веере: подложка-карточка с подписью формата (у правого листа — справа: левый край под передним листом) */
function Paper({ label, end = false, className, children }: { label: string; end?: boolean; className?: string; children: ReactNode }): ReactElement {
  return (
    <span
      className={cn(
        'absolute rounded-lg bg-card shadow-md ring-1 ring-foreground/10 transition-[translate,rotate] duration-300 ease-out-soft dark:ring-foreground/15',
        className,
      )}
    >
      {children}
      <span
        className={cn(
          'absolute bottom-1.5 rounded-[4px] bg-surface px-1 py-px text-[0.5625rem] leading-3 font-semibold tracking-wider text-muted-foreground',
          end ? 'right-1.5' : 'left-1.5',
        )}
      >
        {label}
      </span>
    </span>
  );
}

/** Строки текста на листе PDF / заявки */
function Lines({ widths }: { widths: string[] }): ReactElement {
  return (
    <span className="flex flex-col gap-1.5 p-2.5">
      {widths.map((w, i) => (
        <span key={i} className={cn('h-1 rounded-full bg-foreground/12', w)} />
      ))}
    </span>
  );
}

/** Веер чертежей: PDF, заявка, впереди — развёртка DXF (контур, отверстия, линия гиба) и значок загрузки */
function HeroArt(): ReactElement {
  return (
    <span aria-hidden className="relative mx-auto block h-[6.5rem] w-48">
      <Paper label="PDF" className="top-4 left-5 h-21 w-16 -rotate-12 group-hover/drop:-translate-x-1.5 group-hover/drop:-rotate-[16deg]">
        <Lines widths={['w-9', 'w-7', 'w-10', 'w-6']} />
      </Paper>
      <Paper label="TXT" end className="top-4 right-5 h-21 w-16 rotate-12 group-hover/drop:translate-x-1.5 group-hover/drop:rotate-[16deg]">
        <Lines widths={['w-10', 'w-8', 'w-9']} />
      </Paper>
      <Paper label="DXF" className="top-0 left-1/2 h-24 w-[4.75rem] -translate-x-1/2 shadow-lg group-hover/drop:-translate-y-1">
        <svg viewBox="0 0 60 52" className="absolute inset-x-1.5 top-2 text-foreground/70">
          <path d="M8 8h44v28H36l-5 8H8z" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinejoin="round" />
          <circle cx="17" cy="17" r="3.2" fill="none" stroke="currentColor" strokeWidth="1.4" />
          <circle cx="43" cy="17" r="3.2" fill="none" stroke="currentColor" strokeWidth="1.4" />
          <path d="M8 27h44" stroke="currentColor" strokeOpacity="0.45" strokeWidth="1.2" strokeDasharray="3 2.5" />
        </svg>
      </Paper>
      <span className="absolute right-[3.9rem] -bottom-1 grid size-8 place-items-center rounded-full bg-brand text-brand-foreground shadow-md ring-4 ring-card transition-[translate] duration-300 ease-out-soft group-hover/drop:-translate-y-1">
        <ArrowUp className="size-4" strokeWidth={2.5} />
      </span>
    </span>
  );
}

/** Формат файла в тексте: «DXF», «PDF», «TXT» */
function Fmt({ children }: { children: string }): ReactElement {
  return (
    <span className="inline-flex h-5 items-center rounded-md bg-surface px-1.5 align-[1px] font-mono text-[0.6875rem] font-medium text-foreground/80 ring-1 ring-foreground/[0.07] ring-inset">
      {children}
    </span>
  );
}

const NAME_PARTS: { text: string; what: string }[] = [
  { text: 'НГЭН.745421.0001', what: 'обозначение' },
  { text: 'st3', what: 'материал' },
  { text: 's2mm', what: 'толщина' },
  { text: '5sht', what: 'количество' },
];

/** Подсказка в имени DXF — разобранный по частям пример */
function NameHint(): ReactElement {
  return (
    <div className="mt-8 flex w-full max-w-lg flex-col items-center gap-2.5 rounded-xl bg-surface/80 px-4 py-3 ring-1 ring-foreground/[0.05] ring-inset dark:bg-surface/50">
      <p className="text-xs text-muted-foreground">
        <span className="sr-only">Подсказка в имени DXF: «НГЭН.745421.0001 st3 s2mm 5sht.dxf» — обозначение, материал, толщина, количество.</span>
        <span aria-hidden>Подсказка в имени DXF</span>
      </p>
      <div aria-hidden className="flex flex-wrap items-start justify-center gap-x-3 gap-y-2">
        {NAME_PARTS.map((p) => (
          <span key={p.text} className="flex flex-col items-center gap-1">
            <span className="rounded-md bg-card px-1.5 py-0.5 font-mono text-xs text-foreground shadow-2xs ring-1 ring-foreground/10">{p.text}</span>
            <span className="text-[0.6875rem] leading-none text-muted-foreground">{p.what}</span>
          </span>
        ))}
        <span className="py-0.5 font-mono text-xs text-muted-foreground">.dxf</span>
      </div>
    </div>
  );
}

function Dropzone(): ReactElement {
  // щелчок по фону зоны — выбор файлов (кнопки внутри работают сами)
  const onClick = (e: MouseEvent<HTMLDivElement>) => {
    if ((e.target as HTMLElement).closest('button, a, input')) return;
    openFilePicker();
  };
  return (
    <Empty
      onClick={onClick}
      className={cn(
        'group/drop relative isolate cursor-pointer gap-0 overflow-hidden rounded-2xl border border-dashed border-foreground/15 bg-card/60 px-5 py-9',
        'transition-[border-color,background-color,box-shadow] duration-200 ease-out-soft hover:border-foreground/30 hover:bg-card hover:shadow-sm',
        'sm:px-10 lg:py-12 dark:border-foreground/20 dark:bg-card/40 dark:hover:bg-card/70',
      )}
    >
      <span aria-hidden className="pointer-events-none absolute inset-0 -z-10 bg-blueprint" />
      <EmptyHeader className="max-w-xl gap-0">
        <EmptyMedia className="mb-6">
          <HeroArt />
        </EmptyMedia>
        <EmptyTitle className="text-lg font-semibold tracking-[-0.015em] sm:text-xl">
          <span className="max-sm:hidden">Перетащите папку заказа или чертежи</span>
          <span className="sm:hidden">Загрузите чертежи заказа</span>
        </EmptyTitle>
        <EmptyDescription className="mt-2 max-w-md text-pretty">
          Можно всё сразу — чертежи <Fmt>DXF</Fmt> и <Fmt>PDF</Fmt>, текст заявки <Fmt>TXT</Fmt>, счета. Лишнее пропустим и скажем,
          что именно.
        </EmptyDescription>
      </EmptyHeader>
      <EmptyContent className="mt-7 max-w-none">
        <div className="flex w-full flex-col justify-center gap-2 sm:w-auto sm:flex-row sm:flex-wrap">
          <Button size="lg" onClick={openFilePicker} className="px-3.5">
            <FileUp data-icon="inline-start" />
            Выбрать файлы
            <Kbd className="ml-1 bg-primary-foreground/15 text-primary-foreground ring-primary-foreground/15 max-sm:hidden">{MOD} O</Kbd>
          </Button>
          <Button size="lg" variant="outline" onClick={openFolderPicker} className="px-3.5">
            <FolderUp data-icon="inline-start" />
            Выбрать папку
          </Button>
          <Button size="lg" variant="ghost" onClick={() => openDialog({ kind: 'manual' })} className="px-3.5">
            <Pencil data-icon="inline-start" />
            Деталь без чертежа
          </Button>
        </div>
        <NameHint />
      </EmptyContent>
    </Empty>
  );
}

/** Счётчик символов заявки: «1 234 / 8 000» */
export function RequestCounter({ len, className }: { len: number; className?: string }): ReactElement {
  const over = len > AI_LIMITS.requestChars;
  return (
    <span className={cn('whitespace-nowrap tabular-nums', over && 'text-warn', className)}>
      {n0(len)} / {n0(AI_LIMITS.requestChars)}
    </span>
  );
}

function RequestCard(): ReactElement {
  const request = useStore((s) => s.order.request ?? '');
  return (
    <Card className="h-full gap-3 lg:py-5">
      <CardHeader className="gap-1 lg:px-5">
        <CardTitle className="flex items-center gap-2">
          <label htmlFor="request-input">Заявка клиента</label>
          <Badge variant="secondary" className="font-normal text-muted-foreground">
            необязательно
          </Badge>
        </CardTitle>
        <CardDescription className="text-[0.8125rem]">ИИ сверит количество и обозначения с чертежами.</CardDescription>
      </CardHeader>
      <CardContent className="flex flex-1 flex-col gap-2 lg:px-5">
        <Textarea
          id="request-input"
          value={request}
          onChange={(e) => setRequest(e.target.value)}
          placeholder="Вставьте текст письма: «Прошу счёт… БВС-305Х300.000 — 3 шт»"
          className="max-h-[50dvh] min-h-40 flex-1 resize-y overflow-y-auto"
          spellCheck={false}
        />
        <div className="flex items-center justify-between gap-3 text-xs text-muted-foreground">
          <p className="flex items-center gap-1.5 max-sm:hidden">
            <span>Вставка</span>
            <Kbd>{MOD} V</Kbd>
            <span>— из любого места окна</span>
          </p>
          <RequestCounter len={request.length} className="ml-auto" />
        </div>
      </CardContent>
    </Card>
  );
}

const STEPS: { icon: ReactElement; title: string; text: string }[] = [
  { icon: <Upload />, title: 'Загрузите', text: 'Чертежи и текст заявки — папкой или по одному файлу' },
  { icon: <ListChecks />, title: 'Проверьте', text: 'Цены mc.ru, раскрой листов и замечания ИИ' },
  { icon: <Send />, title: 'Отправьте КП', text: 'Скопируйте текст для письма или распечатайте КП' },
];

/** Как устроен расчёт — три шага одной строкой, между ними стрелки */
function HowItWorks(): ReactElement {
  return (
    <ol aria-label="Как устроен расчёт" className="mt-8 grid gap-4 sm:grid-cols-3 sm:gap-10">
      {STEPS.map((s, i) => (
        <li key={s.title} className="relative flex items-start gap-3">
          <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-card text-foreground/75 shadow-xs ring-1 ring-foreground/[0.08] [&_svg]:size-4">
            {s.icon}
          </span>
          <span className="min-w-0 pt-px">
            <span className="block text-sm font-medium">
              <span className="sr-only">Шаг {i + 1}: </span>
              {s.title}
            </span>
            <span className="block text-[0.8125rem] leading-5 text-pretty text-muted-foreground">{s.text}</span>
          </span>
          {i < STEPS.length - 1 && <ArrowRight aria-hidden className="absolute top-2.5 -right-7 size-4 text-foreground/20 max-sm:hidden" />}
        </li>
      ))}
    </ol>
  );
}

/** Плашка состояния сервиса: точка или значок и текст */
function Status({ mark, children }: { mark: ReactNode; children: ReactNode }): ReactElement {
  return (
    <li className="inline-flex h-7 items-center gap-1.5 rounded-full bg-card/70 px-2.5 text-xs text-muted-foreground ring-1 ring-foreground/[0.07] ring-inset">
      {mark}
      {children}
    </li>
  );
}

function ServicesLine(): ReactElement {
  const loaded = useStore((s) => s.prices.loaded);
  const live = useStore((s) => s.prices.live);
  const book = useStore((s) => s.prices.book);
  const server = useStore((s) => s.ai.server);
  return (
    <ul aria-label="Сервисы" className="mt-6 flex flex-wrap items-center gap-2">
      <Status
        mark={
          <span
            aria-hidden
            className={cn('size-1.5 rounded-full', !loaded ? 'animate-pulse bg-muted-foreground/60' : live ? 'bg-ok' : 'bg-muted-foreground/60')}
          />
        }
      >
        {!loaded ? 'Цены: загружаю…' : live ? `Цены mc.ru: ${book.region}, ${dateShort(book.updatedAt)}` : `Цены: снимок от ${dateDay(book.updatedAt)} (без сервера)`}
      </Status>
      {server && (
        <Status mark={<Sparkles aria-hidden className={cn('size-3', server.configured ? 'text-ai' : 'text-muted-foreground')} />}>
          {server.configured ? `ИИ: ${server.model ?? 'модель'}${server.vision ? ', читает чертежи' : ''}` : 'ИИ не подключён'}
        </Status>
      )}
    </ul>
  );
}

export function EmptyScreen(): ReactElement {
  return (
    <div className="mx-auto w-full max-w-6xl animate-fade-up pt-2 sm:pt-6 lg:pt-10">
      <NoDrawingsAlert />
      <div className="grid items-stretch gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(19rem,23rem)] lg:gap-5">
        <Dropzone />
        <RequestCard />
      </div>
      <HowItWorks />
      <ServicesLine />
    </div>
  );
}
