// Колонка доски и карточка задачи. Карточки перетаскиваются мышью между колонками и внутри колонки (место —
// по линии под курсором); с клавиатуры и на телефоне колонка меняется в карточке задачи.
import { useRef, useState, type DragEvent, type ReactElement } from 'react';
import { MessageCircleQuestionMark, MessageSquare, Paperclip, Plus } from 'lucide-react';
import { Button } from '@/components/ui/button.tsx';
import { Skeleton } from '@/components/ui/skeleton.tsx';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip.tsx';
import { cn } from '@/lib/utils.ts';
import { ago, date, plural } from '@/format.ts';
import { STATUS_HINT, STATUS_LABEL, type Task, type TaskStatus } from '@/core/tasks.ts';
import { moveTask, openTask, patchTasks } from '@/tasks/store.ts';
import { isAgentTask, KindBadge, NoPerson, Person, PriorityMark, TaskStatusIcon } from './shared.tsx';

export const DONE_DAYS = 14;
const MIME = 'application/x-metal-task';

// ширина колонки, пока доска прокручивается вбок (уже 1280 px); шире — колонки делят ширину поровну
const COL_W = 'w-[min(84vw,19rem)] shrink-0 xl:w-auto xl:min-w-0 xl:flex-1';

// ---------- карточка ----------

interface CardProps {
  t: Task;
  agents: Set<string>;
  dragging: boolean;
  onDragStart: (id: number) => void;
  onDragEnd: () => void;
}

function TaskCard({ t, agents, dragging, onDragStart, onDragEnd }: CardProps): ReactElement {
  const agent = isAgentTask(t, agents);
  // агент делает задачу прямо сейчас — кружок робота «дышит»
  const working = agent && t.status === 'doing';
  const nc = t.comments.length;
  const nf = t.files.length;
  return (
    <div
      role="button"
      tabIndex={0}
      draggable
      data-card={t.id}
      aria-label={`${t.title}, задача #${t.id}`}
      onDragStart={(e) => {
        e.dataTransfer.setData(MIME, String(t.id));
        e.dataTransfer.effectAllowed = 'move';
        onDragStart(t.id);
      }}
      onDragEnd={onDragEnd}
      onClick={() => openTask(t.id)}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          openTask(t.id);
        }
      }}
      className={cn(
        'group/card flex cursor-grab flex-col gap-2 rounded-lg bg-card p-3 text-left shadow-xs ring-1 ring-foreground/8 outline-none select-none',
        'transition-[box-shadow,opacity] duration-150 ease-out-soft hover:shadow-sm hover:ring-foreground/15 focus-visible:ring-2 focus-visible:ring-ring active:cursor-grabbing',
        dragging && 'opacity-40 shadow-none',
        t.question && 'ring-warn/45 hover:ring-warn/65',
      )}
    >
      <div className="flex h-4 items-center gap-1.5 text-xs text-muted-foreground">
        <span className="font-medium tabular-nums">#{t.id}</span>
        <span aria-hidden className="text-foreground/20">
          ·
        </span>
        <span className="truncate" title={`Изменена ${date(t.updatedAt)}`}>
          {ago(t.updatedAt)}
        </span>
        <PriorityMark priority={t.priority} className="ms-auto" />
      </div>
      <div className="line-clamp-3 text-[13px] leading-[1.4] font-medium text-foreground max-sm:text-sm">{t.title}</div>
      {t.question && (
        <span className="inline-flex w-fit items-center gap-1 rounded-md bg-warn-soft px-1.5 py-0.5 text-xs font-medium text-warn">
          <MessageCircleQuestionMark aria-hidden className="size-3.5" />
          Агент ждёт ответа
        </span>
      )}
      <div className="flex min-w-0 items-center gap-2.5 text-xs text-muted-foreground">
        <KindBadge kind={t.kind} />
        {nc > 0 && (
          <span className="inline-flex shrink-0 items-center gap-1 tabular-nums" title={`${nc} ${plural(nc, 'комментарий', 'комментария', 'комментариев')}`}>
            <MessageSquare aria-hidden className="size-3.5" />
            {nc}
          </span>
        )}
        {nf > 0 && (
          <span className="inline-flex shrink-0 items-center gap-1 tabular-nums" title={`${nf} ${plural(nf, 'вложение', 'вложения', 'вложений')}`}>
            <Paperclip aria-hidden className="size-3.5" />
            {nf}
          </span>
        )}
        <span className="ms-auto flex shrink-0 items-center">
          {t.assignee ? (
            <span className="relative" title={working ? `${t.assignee} — ИИ-агент, делает задачу` : `Исполнитель: ${t.assignee}`}>
              {working && <span aria-hidden className="absolute -inset-0.5 animate-pulse rounded-full ring-2 ring-ai/35" />}
              <Person name={t.assignee} agent={agent} />
            </span>
          ) : (
            <NoPerson title={`Исполнитель не назначен · автор: ${t.author}`} />
          )}
        </span>
      </div>
    </div>
  );
}

// ---------- колонка ----------

interface ColumnProps {
  status: TaskStatus;
  all: Task[]; // вся колонка (для места при переносе)
  shown: Task[]; // после фильтров
  hiddenDone: number;
  agents: Set<string>;
  dragId: number | null;
  setDragId: (id: number | null) => void;
}

export function Column({ status, all, shown, hiddenDone, agents, dragId, setDragId }: ColumnProps): ReactElement {
  const [drop, setDrop] = useState<number | null>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const visible = shown.filter((t) => t.id !== dragId);

  /** Место среди видимых карточек под курсором */
  const visibleIndexAt = (y: number): number => {
    let i = 0;
    for (const el of listRef.current?.querySelectorAll<HTMLElement>('[data-card]') ?? []) {
      if (el.dataset.card === String(dragId)) continue;
      const r = el.getBoundingClientRect();
      if (y > r.top + r.height / 2) i++;
      else break;
    }
    return i;
  };
  /** Видимое место → задача, перед которой встать (часть карточек может быть скрыта фильтром); null — в конец */
  const beforeAt = (vi: number, moved: number): number | null => {
    if (vi < visible.length) return visible[vi].id;
    if (!visible.length) return null;
    const full = all.filter((t) => t.id !== moved);
    return full[full.findIndex((t) => t.id === visible[visible.length - 1].id) + 1]?.id ?? null;
  };
  const isTaskDrag = (e: DragEvent) => e.dataTransfer.types.includes(MIME);
  const label = STATUS_LABEL[status];

  return (
    <section
      aria-labelledby={`col-${status}`}
      data-column={status}
      className={cn(
        'flex max-h-full snap-start flex-col rounded-xl transition-[background-color,box-shadow] duration-150 ease-out-soft',
        COL_W,
        drop != null && 'bg-foreground/3.5 ring-1 ring-ring/30 ring-inset',
      )}
      onDragOver={(e) => {
        if (!isTaskDrag(e)) return;
        e.preventDefault();
        e.dataTransfer.dropEffect = 'move';
        const i = visibleIndexAt(e.clientY);
        if (i !== drop) setDrop(i);
      }}
      onDragLeave={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setDrop(null);
      }}
      onDrop={(e) => {
        if (!isTaskDrag(e)) return;
        e.preventDefault();
        const id = Number(e.dataTransfer.getData(MIME));
        const vi = visibleIndexAt(e.clientY);
        setDrop(null);
        setDragId(null);
        if (id) moveTask(id, status, beforeAt(vi, id));
      }}
    >
      <header className="flex h-10 shrink-0 items-center gap-2 ps-2 pe-1">
        <TaskStatusIcon status={status} />
        <Tooltip>
          <TooltipTrigger asChild>
            <h2 id={`col-${status}`} className="cursor-default rounded-sm text-[13px] font-semibold tracking-tight outline-none focus-visible:ring-2 focus-visible:ring-ring" tabIndex={0}>
              {label}
            </h2>
          </TooltipTrigger>
          <TooltipContent className="max-w-64">{STATUS_HINT[status]}</TooltipContent>
        </Tooltip>
        <span className="text-xs text-muted-foreground tabular-nums">{shown.length}</span>
        {status !== 'done' && (
          <Tooltip>
            <TooltipTrigger asChild>
              <Button
                size="icon-xs"
                variant="ghost"
                className="ms-auto text-muted-foreground pointer-coarse:size-9"
                aria-label={`Новая задача в «${label}»`}
                onClick={() => patchTasks({ creating: { status } })}
              >
                <Plus />
              </Button>
            </TooltipTrigger>
            <TooltipContent>Новая задача в «{label}»</TooltipContent>
          </Tooltip>
        )}
      </header>
      <div ref={listRef} className="flex min-h-16 flex-1 flex-col gap-2 overflow-y-auto px-1 pt-0.5 pb-3">
        {shown.map((t, i) => {
          const before = drop != null && visible.indexOf(t) === drop && t.id !== dragId;
          return (
            <div key={t.id} className="flex flex-col gap-2">
              {before && <DropLine />}
              <TaskCard t={t} agents={agents} dragging={t.id === dragId} onDragStart={setDragId} onDragEnd={() => (setDragId(null), setDrop(null))} />
              {i === shown.length - 1 && drop === visible.length && <DropLine />}
            </div>
          );
        })}
        {!shown.length && (
          <div
            className={cn(
              'grid min-h-24 place-items-center rounded-lg border border-dashed px-3 py-5 text-center text-xs text-pretty text-muted-foreground transition-colors duration-150',
              drop != null ? 'border-ring/60 bg-ring/6 text-foreground' : dragId != null ? 'border-foreground/25' : 'border-foreground/12',
            )}
          >
            {drop != null ? 'Отпустите — задача встанет сюда' : status === 'todo' ? 'Перетащите сюда то, что можно делать' : 'Пусто'}
          </div>
        )}
        {status === 'done' && hiddenDone > 0 && (
          <Button size="xs" variant="ghost" className="self-center text-muted-foreground pointer-coarse:h-9" onClick={() => patchTasks({ allDone: true })}>
            Показать старше {DONE_DAYS} дней: {hiddenDone}
          </Button>
        )}
      </div>
    </section>
  );
}

/** Куда встанет карточка: линия с кружком в начале */
const DropLine = () => (
  <div aria-hidden className="relative mx-1 h-0.5 shrink-0 rounded-full bg-ring">
    <span className="absolute top-1/2 -left-1 size-2 -translate-y-1/2 rounded-full border-2 border-ring bg-background" />
  </div>
);

/** Доска грузится: заголовки колонок и несколько карточек-заглушек */
export function BoardSkeleton(): ReactElement {
  const cards = [2, 3, 1, 2, 1];
  return (
    <div className="flex min-h-0 flex-1 gap-3 overflow-hidden px-4 pb-4 lg:px-6 xl:gap-4" aria-busy="true" aria-label="Загрузка доски">
      {cards.map((n, c) => (
        <div key={c} className={cn('flex flex-col gap-2', COL_W)}>
          <div className="flex h-10 items-center gap-2 ps-2">
            <Skeleton className="size-3.5 rounded-full" />
            <Skeleton className="h-3.5 w-20" />
          </div>
          {Array.from({ length: n }, (_, i) => (
            <div key={i} className="mx-1 flex flex-col gap-2.5 rounded-lg bg-card p-3 shadow-xs ring-1 ring-foreground/8">
              <Skeleton className="h-3 w-16" />
              <Skeleton className="h-3.5 w-full" />
              <Skeleton className={cn('h-3.5', i % 2 ? 'w-1/2' : 'w-3/4')} />
              <div className="flex items-center gap-2 pt-0.5">
                <Skeleton className="h-5 w-16" />
                <Skeleton className="ms-auto size-5 rounded-full" />
              </div>
            </div>
          ))}
        </div>
      ))}
    </div>
  );
}
