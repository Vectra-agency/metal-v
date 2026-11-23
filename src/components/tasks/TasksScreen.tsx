// Экран «Задачи и доработки» (/tasks): канбан-доска на всю высоту окна. Карточки перетаскиваются мышью между
// колонками и внутри колонки; с клавиатуры и на телефоне колонка меняется в карточке задачи.
// Доска общая для всех, кто вошёл: перечитывается раз в 15 с и при возврате во вкладку.
// Пока колонки не помещаются (уже 1280 px), над доской — переключатель колонок: видно, где вы и сколько где задач.
import { useEffect, useMemo, useRef, useState, type ReactElement } from 'react';
import { Bot, Plus, SearchX, SquareKanban, TriangleAlert, Users, X } from 'lucide-react';
import { Button } from '@/components/ui/button.tsx';
import { Empty, EmptyContent, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from '@/components/ui/empty.tsx';
import { Input } from '@/components/ui/input.tsx';
import { Kbd } from '@/components/ui/kbd.tsx';
import { Select, SelectContent, SelectItem, SelectSeparator, SelectTrigger, SelectValue } from '@/components/ui/select.tsx';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip.tsx';
import { ErrorBoundary } from '@/components/common/ErrorBoundary.tsx';
import { Search } from '@/components/common/icons.ts';
import { isEditable } from '@/components/common/dom.ts';
import { cn } from '@/lib/utils.ts';
import { columnTasks, KIND_LABEL, STATUS_LABEL, TASK_KINDS, TASK_STATUSES, type Task, type TaskStatus } from '@/core/tasks.ts';
import { getTasks, patchTasks, refreshBoard, useTasks, type TaskFilter } from '@/tasks/store.ts';
import { AgentDialog } from './AgentDialog.tsx';
import { BoardSkeleton, Column, DONE_DAYS } from './BoardColumn.tsx';
import { NameDialog } from './NameDialog.tsx';
import { NewTaskDialog } from './NewTaskDialog.tsx';
import { TaskSheet } from './TaskSheet.tsx';
import { KindIcon, Person, TaskStatusIcon, useAgentNames } from './shared.tsx';

const POLL_MS = 15_000;

const norm = (s: string) => s.toLowerCase().replace(/ё/g, 'е');

function matches(t: Task, f: TaskFilter): boolean {
  if (f.kind !== 'all' && t.kind !== f.kind) return false;
  if (f.person && t.author !== f.person && t.assignee !== f.person) return false;
  const q = norm(f.q.trim());
  if (!q) return true;
  if (/^#?\d+$/.test(q)) return String(t.id) === q.replace('#', '');
  return norm(`${t.title}\n${t.description}`).includes(q);
}

interface Col {
  status: TaskStatus;
  all: Task[];
  shown: Task[];
  hiddenDone: number;
}

// ---------- панель фильтров ----------

const setFilter = (p: Partial<TaskFilter>) => patchTasks({ filter: { ...getTasks().filter, ...p } });
const resetFilter = () => setFilter({ q: '', kind: 'all', person: '' });

// выбранный фильтр заметен: рамка темнее, подпись плотнее (у поиска и так виден текст)
const ACTIVE_FILTER = 'border-foreground/35 font-medium dark:border-foreground/30';

function Toolbar({ total, shown }: { total: number; shown: number }): ReactElement {
  const f = useTasks((s) => s.filter);
  const me = useTasks((s) => s.me);
  const people = useTasks((s) => s.board?.people);
  const filtered = !!(f.q.trim() || f.kind !== 'all' || f.person);
  const names = useMemo(() => [...new Set([...(me ? [me] : []), ...(people ?? [])])], [me, people]);
  return (
    <div className="flex flex-wrap items-center gap-2 px-4 pt-3 pb-2 lg:px-6">
      <div className="relative order-1 min-w-0 flex-1 sm:w-52 sm:flex-none lg:w-64">
        <Search aria-hidden className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" />
        <Input
          id="tasks-search"
          type="search"
          value={f.q}
          onChange={(e) => setFilter({ q: e.target.value })}
          placeholder="Поиск или #номер"
          aria-label="Поиск задач"
          // свой крестик вместо синего системного; Esc в поле по-прежнему очищает
          className="peer h-8 ps-8 pe-8 pointer-coarse:h-9 [&::-webkit-search-cancel-button]:hidden"
        />
        {f.q ? (
          <Button
            size="icon-xs"
            variant="ghost"
            className="absolute top-1/2 right-1 -translate-y-1/2 text-muted-foreground pointer-coarse:size-7"
            aria-label="Очистить поиск"
            onClick={() => {
              setFilter({ q: '' });
              document.getElementById('tasks-search')?.focus();
            }}
          >
            <X />
          </Button>
        ) : (
          <Kbd aria-hidden className="absolute top-1/2 right-2 -translate-y-1/2 peer-focus-visible:hidden pointer-coarse:hidden">
            /
          </Kbd>
        )}
      </div>

      {/* на телефоне фильтры — второй строкой */}
      <div aria-hidden className="order-3 h-0 basis-full sm:hidden" />

      <Select value={f.kind} onValueChange={(v) => setFilter({ kind: v as TaskFilter['kind'] })}>
        <SelectTrigger size="sm" aria-label="Тип задач" className={cn('order-3 min-w-0 flex-1 sm:order-2 sm:w-36 sm:flex-none pointer-coarse:h-9', f.kind !== 'all' && ACTIVE_FILTER)}>
          <SelectValue />
        </SelectTrigger>
        <SelectContent position="popper">
          <SelectItem value="all">Все типы</SelectItem>
          <SelectSeparator />
          {TASK_KINDS.map((k) => (
            <SelectItem key={k} value={k}>
              <KindIcon kind={k} className="size-3.5" />
              {KIND_LABEL[k]}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      <Select value={f.person || '*'} onValueChange={(v) => setFilter({ person: v === '*' ? '' : v })}>
        <SelectTrigger size="sm" aria-label="Чьи задачи" className={cn('order-3 min-w-0 flex-1 sm:order-2 sm:w-44 sm:flex-none pointer-coarse:h-9', f.person && ACTIVE_FILTER)}>
          <SelectValue />
        </SelectTrigger>
        <SelectContent position="popper">
          <SelectItem value="*">
            <Users aria-hidden className="size-3.5 text-muted-foreground" />
            Все люди
          </SelectItem>
          {names.length > 0 && <SelectSeparator />}
          {names.map((n) => (
            <SelectItem key={n} value={n}>
              <Person name={n} size="xs" decorative />
              {n === me ? `Мои (${n})` : n}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>

      {filtered && (
        <div className="order-4 flex items-center gap-1 text-xs text-muted-foreground sm:order-2">
          <span className="ps-1 tabular-nums" aria-live="polite">
            {shown} из {total}
          </span>
          <Button size="sm" variant="ghost" className="pointer-coarse:h-9" onClick={resetFilter}>
            Сбросить
          </Button>
        </div>
      )}

      <Tooltip>
        <TooltipTrigger asChild>
          <Button size="sm" variant="outline" className="order-3 sm:order-2 sm:ms-auto max-lg:px-2 pointer-coarse:h-9 pointer-coarse:min-w-9" onClick={() => patchTasks({ agentHelp: true })}>
            <Bot data-icon="inline-start" />
            <span className="max-lg:sr-only">ИИ-агенты</span>
          </Button>
        </TooltipTrigger>
        <TooltipContent>Как подключить ИИ-агента к доске</TooltipContent>
      </Tooltip>
      <Tooltip>
        <TooltipTrigger asChild>
          <Button size="sm" className="order-2 sm:order-3 max-sm:px-2 pointer-coarse:h-9 pointer-coarse:min-w-9" onClick={() => patchTasks({ creating: { status: 'backlog' } })}>
            <Plus data-icon="inline-start" />
            <span className="max-sm:sr-only">Новая задача</span>
          </Button>
        </TooltipTrigger>
        <TooltipContent>
          Новая задача <Kbd>N</Kbd>
        </TooltipContent>
      </Tooltip>
    </div>
  );
}

// ---------- переключатель колонок (узкий экран) ----------

function ColumnTabs({ cols, inView, onPick }: { cols: Col[]; inView: ReadonlySet<TaskStatus>; onPick: (s: TaskStatus) => void }): ReactElement {
  const ref = useRef<HTMLElement>(null);
  // текущая колонка ушла за край полосы (телефон) — подвинуть полосу, чтобы её было видно
  useEffect(() => {
    const nav = ref.current;
    const el = nav?.querySelector<HTMLElement>('[aria-current]');
    if (!nav || !el || nav.scrollWidth <= nav.clientWidth) return;
    const l = el.offsetLeft - 16;
    const r = el.offsetLeft + el.offsetWidth + 16;
    if (l < nav.scrollLeft) nav.scrollTo({ left: l, behavior: 'smooth' });
    else if (r > nav.scrollLeft + nav.clientWidth) nav.scrollTo({ left: r - nav.clientWidth, behavior: 'smooth' });
  }, [inView]);
  return (
    <nav ref={ref} aria-label="Колонки доски" className="relative flex shrink-0 gap-1 overflow-x-auto px-4 pb-2 scrollbar-none lg:px-6 xl:hidden">
      {cols.map((c) => {
        const on = inView.has(c.status);
        return (
          <button
            key={c.status}
            type="button"
            aria-current={on ? 'true' : undefined}
            onClick={() => onPick(c.status)}
            className={cn(
              'inline-flex h-8 shrink-0 items-center gap-1.5 rounded-lg px-2.5 text-[13px] font-medium whitespace-nowrap transition-[color,background-color,box-shadow] duration-150 outline-none focus-visible:ring-2 focus-visible:ring-ring pointer-coarse:h-9',
              on ? 'bg-card text-foreground shadow-xs ring-1 ring-foreground/8' : 'text-muted-foreground hover:bg-foreground/5 hover:text-foreground',
            )}
          >
            <TaskStatusIcon status={c.status} />
            {STATUS_LABEL[c.status]}
            <span className="text-xs text-muted-foreground tabular-nums">{c.shown.length}</span>
          </button>
        );
      })}
    </nav>
  );
}

/** Какие колонки сейчас видны в прокручиваемой вбок доске (видна хотя бы на 60 %) */
function useColumnsInView(root: HTMLDivElement | null): ReadonlySet<TaskStatus> {
  const [inView, setInView] = useState<ReadonlySet<TaskStatus>>(() => new Set<TaskStatus>(['backlog']));
  useEffect(() => {
    if (!root || typeof IntersectionObserver === 'undefined') return;
    const io = new IntersectionObserver(
      (entries) =>
        setInView((prev) => {
          const next = new Set(prev);
          for (const e of entries) {
            const s = (e.target as HTMLElement).dataset.column as TaskStatus;
            if (e.intersectionRatio >= 0.6) next.add(s);
            else next.delete(s);
          }
          return next;
        }),
      { root, threshold: [0, 0.6, 1] },
    );
    root.querySelectorAll('[data-column]').forEach((el) => io.observe(el));
    return () => io.disconnect();
  }, [root]);
  return inView;
}

// ---------- пустые состояния ----------

function BoardEmpty(): ReactElement {
  return (
    <div className="relative flex flex-1 items-center justify-center overflow-hidden px-4 pb-10">
      <div aria-hidden className="absolute inset-0 bg-dots [mask-image:radial-gradient(ellipse_at_center,#000_20%,transparent_70%)]" />
      <Empty className="relative max-w-xl animate-fade-up gap-5">
        <EmptyHeader>
          <EmptyMedia variant="icon" className="size-11 rounded-xl bg-card shadow-sm ring-1 ring-foreground/8 [&_svg:not([class*='size-'])]:size-5">
            <SquareKanban />
          </EmptyMedia>
          <EmptyTitle className="text-base font-semibold">Задач пока нет</EmptyTitle>
          <EmptyDescription>Заведите первую: ошибку, доработку или идею. Из «К работе» задачи берут и люди, и ИИ-агенты.</EmptyDescription>
        </EmptyHeader>
        <EmptyContent className="flex-row justify-center gap-2">
          <Button onClick={() => patchTasks({ creating: { status: 'backlog' } })}>
            <Plus data-icon="inline-start" />
            Новая задача
          </Button>
          <Button variant="outline" onClick={() => patchTasks({ agentHelp: true })}>
            <Bot data-icon="inline-start" />
            ИИ-агенты
          </Button>
        </EmptyContent>
        {/* путь задачи по доске */}
        <ol aria-label="Колонки доски" className="flex flex-wrap items-center justify-center gap-x-1.5 gap-y-2 pt-2 text-xs text-muted-foreground">
          {TASK_STATUSES.map((s, i) => (
            <li key={s} className="flex items-center gap-1.5">
              {i > 0 && (
                <span aria-hidden className="text-foreground/25 max-sm:hidden">
                  →
                </span>
              )}
              <span className="inline-flex items-center gap-1.5 rounded-md bg-card px-2 py-1 shadow-2xs ring-1 ring-foreground/8">
                <TaskStatusIcon status={s} className="size-3" />
                {STATUS_LABEL[s]}
              </span>
            </li>
          ))}
        </ol>
      </Empty>
    </div>
  );
}

function NothingFound(): ReactElement {
  return (
    <div className="flex flex-1 items-start justify-center px-4 pt-16">
      <Empty className="max-w-sm animate-fade-up">
        <EmptyHeader>
          <EmptyMedia variant="icon">
            <SearchX />
          </EmptyMedia>
          <EmptyTitle>Ничего не найдено</EmptyTitle>
          <EmptyDescription>Под поиск и фильтры не подходит ни одна задача.</EmptyDescription>
        </EmptyHeader>
        <EmptyContent>
          <Button variant="outline" onClick={resetFilter}>
            Сбросить фильтры
          </Button>
        </EmptyContent>
      </Empty>
    </div>
  );
}

function LoadFailed({ error }: { error: string }): ReactElement {
  return (
    <div role="alert" className="flex flex-1 items-start justify-center px-4 pt-16">
      <Empty className="max-w-sm animate-fade-up">
        <EmptyHeader>
          <EmptyMedia variant="icon" className="bg-danger-soft text-danger">
            <TriangleAlert />
          </EmptyMedia>
          <EmptyTitle>Не удалось загрузить доску</EmptyTitle>
          <EmptyDescription>{error}</EmptyDescription>
        </EmptyHeader>
        <EmptyContent>
          <Button variant="outline" onClick={() => void refreshBoard(true)}>
            Повторить
          </Button>
        </EmptyContent>
      </Empty>
    </div>
  );
}

// ---------- экран ----------

function useBoardSync(): void {
  useEffect(() => {
    void refreshBoard(true);
    const tick = () => {
      if (document.visibilityState === 'visible') void refreshBoard();
    };
    const timer = setInterval(tick, POLL_MS);
    document.addEventListener('visibilitychange', tick);
    window.addEventListener('focus', tick);
    return () => {
      clearInterval(timer);
      document.removeEventListener('visibilitychange', tick);
      window.removeEventListener('focus', tick);
    };
  }, []);
}

/** Файл, брошенный мимо карточки задачи, браузер открыл бы вместо доски — не даём */
function useSwallowFileDrops(): void {
  useEffect(() => {
    const stop = (e: globalThis.DragEvent) => {
      if (e.dataTransfer?.types.includes('Files')) e.preventDefault();
    };
    window.addEventListener('dragover', stop);
    window.addEventListener('drop', stop);
    return () => {
      window.removeEventListener('dragover', stop);
      window.removeEventListener('drop', stop);
    };
  }, []);
}

/** «/» — к поиску, «n» (или «т») — новая задача */
function useBoardKeys(): void {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.defaultPrevented || e.repeat || e.ctrlKey || e.metaKey || e.altKey || isEditable(e.target)) return;
      const s = getTasks();
      if (s.openId != null || s.creating || s.naming || s.agentHelp) return;
      if (e.key === '/' || e.code === 'Slash') {
        e.preventDefault();
        document.getElementById('tasks-search')?.focus();
      } else if (e.code === 'KeyN') {
        e.preventDefault();
        patchTasks({ creating: { status: 'backlog' } });
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);
}

export function TasksScreen(): ReactElement {
  const board = useTasks((s) => s.board);
  const loading = useTasks((s) => s.loading);
  const error = useTasks((s) => s.error);
  const filter = useTasks((s) => s.filter);
  const allDone = useTasks((s) => s.allDone);
  const agents = useAgentNames();
  const [dragId, setDragId] = useState<number | null>(null);
  // доска, прокручиваемая вбок: состояние, а не ref — по ней следим, какие колонки видны
  const [scroller, setScroller] = useState<HTMLDivElement | null>(null);
  const inView = useColumnsInView(scroller);
  useBoardSync();
  useSwallowFileDrops();
  useBoardKeys();

  useEffect(() => {
    const prev = document.title;
    document.title = 'Задачи — Расчёт деталей';
    return () => {
      document.title = prev;
    };
  }, []);

  const cols = useMemo<Col[]>(() => {
    const tasks = board?.tasks ?? [];
    const since = new Date(Date.now() - DONE_DAYS * 864e5).toISOString();
    return TASK_STATUSES.map((status) => {
      const all = columnTasks(tasks, status);
      let shown = all.filter((t) => matches(t, filter));
      let hiddenDone = 0;
      if (status === 'done' && !allDone) {
        const recent = shown.filter((t) => t.updatedAt >= since);
        hiddenDone = shown.length - recent.length;
        shown = recent;
      }
      return { status, all, shown, hiddenDone };
    });
  }, [board, filter, allDone]);

  const total = board?.tasks.length ?? 0;
  const shown = cols.reduce((n, c) => n + c.shown.length + c.hiddenDone, 0);
  const filtered = !!(filter.q.trim() || filter.kind !== 'all' || filter.person);
  const pick = (s: TaskStatus) => scroller?.querySelector(`[data-column="${s}"]`)?.scrollIntoView({ behavior: 'smooth', inline: 'start', block: 'nearest' });

  let body: ReactElement;
  if (!board && loading) body = <BoardSkeleton />;
  else if (!board && error) body = <LoadFailed error={error} />;
  else if (!board) body = <BoardSkeleton />; // до первого запроса — не мигаем пустыми колонками
  else if (!total) body = <BoardEmpty />;
  else if (filtered && !shown) body = <NothingFound />;
  else
    body = (
      <>
        <ColumnTabs cols={cols} inView={inView} onPick={pick} />
        {/* доска — relative: подписи sr-only (position: absolute) в дальних колонках иначе отсчитываются от окна
            и на телефоне раздвигают страницу вбок */}
        <div
          ref={setScroller}
          className="relative flex min-h-0 flex-1 snap-x scroll-px-4 gap-3 overflow-x-auto px-4 pb-4 max-sm:snap-mandatory lg:scroll-px-6 lg:px-6 xl:gap-4"
          onDragEnd={() => setDragId(null)}
        >
          {cols.map((c) => (
            <Column key={c.status} {...c} agents={agents} dragId={dragId} setDragId={setDragId} />
          ))}
        </div>
      </>
    );

  return (
    <main className="flex min-h-0 flex-1 flex-col">
      <Toolbar total={total} shown={shown} />
      {error && board && (
        <div role="alert" className="mx-4 mb-2 flex animate-fade-up items-center gap-2.5 rounded-lg bg-danger-soft py-1.5 ps-3 pe-1.5 text-sm text-danger ring-1 ring-danger/20 ring-inset lg:mx-6">
          <TriangleAlert aria-hidden className="size-4 shrink-0" />
          <span className="min-w-0 flex-1">Не удалось обновить доску: {error}. Показана последняя загруженная версия.</span>
          <Button size="xs" variant="ghost" className="shrink-0 text-danger hover:bg-danger/10 hover:text-danger pointer-coarse:h-9" onClick={() => void refreshBoard(true)}>
            Повторить
          </Button>
        </div>
      )}
      <ErrorBoundary scope="panel" label="Доска задач">
        {body}
      </ErrorBoundary>
      <TaskSheet />
      <NewTaskDialog />
      <NameDialog />
      <AgentDialog />
    </main>
  );
}
