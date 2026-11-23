// Общее для доски задач: значки колонки, типа и приоритета, кружок с инициалами (или значок агента), текст со ссылками.
import { Fragment, useMemo, type CSSProperties, type ReactElement, type ReactNode } from 'react';
import { Bot, Bug, Lightbulb, UserRound, Wrench } from 'lucide-react';
import { cn } from '@/lib/utils.ts';
import { KIND_LABEL, PRIORITY_LABEL, type Task, type TaskKind, type TaskPriority, type TaskStatus } from '@/core/tasks.ts';
import { openTask, useTasks } from '@/tasks/store.ts';

// ---------- колонка ----------

// цвет колонки несёт смысл: бэклог и «к работе» — нейтральные, «в работе» — синий (идёт работа),
// «на проверке» — внимание (ждёт человека), «готово» — успех
const STATUS_TONE: Record<TaskStatus, string> = {
  backlog: 'text-muted-foreground',
  todo: 'text-foreground/55',
  doing: 'text-ring',
  review: 'text-warn',
  done: 'text-ok',
};

/** Значок колонки: пунктир — бэклог, пустой круг — к работе, половина — в работе, три четверти — на проверке, галочка — готово */
export function TaskStatusIcon({ status, className }: { status: TaskStatus; className?: string }): ReactElement {
  return (
    <svg viewBox="0 0 14 14" fill="none" aria-hidden className={cn('size-3.5 shrink-0', STATUS_TONE[status], className)}>
      {status === 'done' ? (
        <>
          <circle cx="7" cy="7" r="6.5" fill="currentColor" />
          <path d="m4.3 7.2 1.8 1.8 3.6-3.7" className="stroke-ok-foreground" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
        </>
      ) : (
        <>
          <circle cx="7" cy="7" r="5.75" stroke="currentColor" strokeWidth="1.5" strokeDasharray={status === 'backlog' ? '1.55 2.06' : undefined} />
          {status === 'doing' && <path d="M7 7V3.5a3.5 3.5 0 0 1 0 7Z" fill="currentColor" />}
          {status === 'review' && <path d="M7 7V3.5a3.5 3.5 0 1 1-3.5 3.5Z" fill="currentColor" />}
        </>
      )}
    </svg>
  );
}

// ---------- тип ----------

const KIND_ICON: Record<TaskKind, typeof Bug> = { feature: Lightbulb, improvement: Wrench, bug: Bug };
// цвет — только у значка: ошибка красная, новое зелёное, доработка нейтральная; сама плашка спокойная
const KIND_TONE: Record<TaskKind, string> = { feature: 'text-ok', improvement: 'text-muted-foreground', bug: 'text-danger' };

export function KindIcon({ kind, className }: { kind: TaskKind; className?: string }): ReactElement {
  const Icon = KIND_ICON[kind];
  return <Icon aria-hidden className={cn('shrink-0', KIND_TONE[kind], className)} />;
}

export function KindBadge({ kind, className }: { kind: TaskKind; className?: string }): ReactElement {
  return (
    <span
      className={cn(
        'inline-flex h-5 shrink-0 items-center gap-1 rounded-md px-1.5 text-[11px] font-medium whitespace-nowrap text-muted-foreground ring-1 ring-foreground/10 ring-inset',
        className,
      )}
    >
      <KindIcon kind={kind} className="size-3" />
      {KIND_LABEL[kind]}
    </span>
  );
}

// ---------- приоритет ----------

const PRIORITY_TONE: Record<TaskPriority, string> = { low: 'text-muted-foreground', normal: 'text-muted-foreground', high: 'text-warn', urgent: 'text-danger' };
const BARS: Record<TaskPriority, number> = { low: 1, normal: 2, high: 3, urgent: 3 };

/** Приоритет значком: столбики (низкий — один, обычный — два, высокий — три), срочно — квадрат с «!» */
export function PriorityIcon({ priority, className }: { priority: TaskPriority; className?: string }): ReactElement {
  return (
    <svg viewBox="0 0 14 14" aria-hidden className={cn('size-3.5 shrink-0', PRIORITY_TONE[priority], className)}>
      {priority === 'urgent' ? (
        <>
          <rect x="1" y="1" width="12" height="12" rx="3.5" fill="currentColor" />
          <path d="M7 3.9v3.6" className="stroke-danger-foreground" strokeWidth="1.7" strokeLinecap="round" />
          <circle cx="7" cy="10.1" r="1" className="fill-danger-foreground" />
        </>
      ) : (
        [0, 1, 2].map((i) => (
          <rect key={i} x={1.5 + i * 4} y={9 - i * 3.5} width="3" height={3.5 + i * 3.5} rx="1" fill="currentColor" opacity={i < BARS[priority] ? 1 : 0.22} />
        ))
      )}
    </svg>
  );
}

/** Приоритет на карточке; обычный — ничего (отмечаем только то, что выделяется) */
export function PriorityMark({ priority, className }: { priority: TaskPriority; className?: string }): ReactElement | null {
  if (priority === 'normal') return null;
  return (
    <span className={cn('inline-flex items-center', className)} title={`Приоритет: ${PRIORITY_LABEL[priority]}`}>
      <PriorityIcon priority={priority} />
      <span className="sr-only">Приоритет: {PRIORITY_LABEL[priority]}</span>
    </span>
  );
}

// ---------- люди ----------

const initials = (name: string) =>
  name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]!.toUpperCase())
    .join('') || '?';

// оттенок кружка — от имени: один и тот же человек всегда одного цвета. Своя приглушённая гамма, а не цвета
// категорий и статусов — те на сайте несут смысл. Оттенки через 45°: соседние не путаются; фиолетового нет —
// он у ИИ-агентов
const HUES = [255, 210, 165, 120, 75, 30, 345];

/** FNV-1a с перемешиванием (murmur3 fmix): похожие имена не сбиваются в один оттенок */
function hashName(s: string): number {
  let h = 0x811c9dc5;
  for (const c of s) {
    h ^= c.charCodeAt(0);
    h = Math.imul(h, 0x01000193);
  }
  h ^= h >>> 16;
  h = Math.imul(h, 0x85ebca6b);
  h ^= h >>> 13;
  h = Math.imul(h, 0xc2b2ae35);
  h ^= h >>> 16;
  return h >>> 0;
}
const hueOf = (name: string) => HUES[hashName(name) % HUES.length];

const BOX = { xs: 'size-4 text-[8px]', sm: 'size-5 text-[10px]', md: 'size-7 text-xs' } as const;
const BOT = { xs: 'size-2.5', sm: 'size-3', md: 'size-4' } as const;
type Size = keyof typeof BOX;

/** decorative — имя уже написано рядом (пункт списка): без подсказки и без текста для экранного диктора */
export function Person({ name, agent, size = 'sm', decorative, className }: { name: string; agent?: boolean; size?: Size; decorative?: boolean; className?: string }): ReactElement {
  if (agent)
    return (
      <span
        className={cn('inline-grid shrink-0 place-items-center rounded-full bg-ai-soft text-ai ring-1 ring-ai/15 ring-inset', BOX[size], className)}
        title={decorative ? undefined : `${name} — ИИ-агент`}
        aria-hidden={decorative || undefined}
      >
        <Bot aria-hidden className={BOT[size]} />
        {!decorative && <span className="sr-only">{name} (ИИ-агент)</span>}
      </span>
    );
  return (
    <span
      style={{ '--h': hueOf(name) } as CSSProperties}
      className={cn(
        'inline-grid shrink-0 place-items-center rounded-full leading-none font-semibold select-none',
        'bg-[oklch(0.925_0.04_var(--h))] text-[oklch(0.4_0.09_var(--h))] dark:bg-[oklch(0.34_0.055_var(--h))] dark:text-[oklch(0.9_0.05_var(--h))]',
        BOX[size],
        className,
      )}
      title={decorative ? undefined : name}
      aria-hidden
    >
      {initials(name)}
    </span>
  );
}

/** Нет исполнителя: пунктирный кружок на месте аватара */
export function NoPerson({ size = 'sm', className, title }: { size?: Size; className?: string; title?: string }): ReactElement {
  return (
    <span className={cn('inline-grid shrink-0 place-items-center rounded-full border border-dashed border-foreground/20 text-muted-foreground/70', BOX[size], className)} title={title} aria-hidden>
      <UserRound className={BOT[size]} />
    </span>
  );
}

/** Имена, которые писали на доску как ИИ-агенты (CLI) — для значка робота вместо инициалов */
export function useAgentNames(): Set<string> {
  const tasks = useTasks((s) => s.board?.tasks);
  return useMemo(() => {
    const out = new Set<string>();
    for (const t of tasks ?? []) {
      if (t.agent) out.add(t.author);
      for (const c of t.comments) if (c.agent) out.add(c.author);
      for (const e of t.events) if (e.agent) out.add(e.author);
    }
    return out;
  }, [tasks]);
}

export const isAgentTask = (t: Task, agents: Set<string>): boolean => !!t.assignee && agents.has(t.assignee);

// ---------- текст ----------

const TOKEN = /(https?:\/\/[^\s<>"'«»]+[^\s<>"'«».,;:!?)\]])|(#\d{1,7})\b|(`[^`\n]+`)/g;

/** Текст как есть (переносы строк сохраняются), с живыми ссылками, #12 — открыть задачу, `код` — моноширинно */
export function RichText({ text, className }: { text: string; className?: string }): ReactElement {
  const parts: ReactNode[] = [];
  let last = 0;
  for (const m of text.matchAll(TOKEN)) {
    const i = m.index ?? 0;
    if (i > last) parts.push(text.slice(last, i));
    if (m[1])
      parts.push(
        <a key={i} href={m[1]} target="_blank" rel="noreferrer noopener" className="break-all text-foreground underline decoration-foreground/30 underline-offset-2 hover:decoration-foreground">
          {m[1]}
        </a>,
      );
    else if (m[2]) {
      const id = Number(m[2].slice(1));
      parts.push(
        <button key={i} type="button" className="font-medium text-foreground underline decoration-foreground/30 underline-offset-2 hover:decoration-foreground" onClick={() => openTask(id)}>
          {m[2]}
        </button>,
      );
    } else
      parts.push(
        <code key={i} className="rounded-md bg-foreground/6 px-1 py-px font-mono text-[0.85em]">
          {m[3]!.slice(1, -1)}
        </code>,
      );
    last = i + m[0].length;
  }
  if (last < text.length) parts.push(text.slice(last));
  return (
    <div className={cn('text-sm break-words whitespace-pre-wrap', className)}>
      {parts.map((p, k) => (
        <Fragment key={k}>{p}</Fragment>
      ))}
    </div>
  );
}

/** Excel, Word, Таблицы кладут в буфер и текст, и картинку — вставляем текст, а не вложение */
export const copiedFromOffice = (dt: DataTransfer): boolean => !!dt.getData('text/plain').trim() && dt.types.includes('text/html');

/** «12 КБ», «1,4 МБ» */
export function fileSize(n: number): string {
  if (n < 1024 * 1024) return `${Math.max(1, Math.round(n / 1024))} КБ`;
  return `${(n / 1024 / 1024).toLocaleString('ru-RU', { maximumFractionDigits: 1 })} МБ`;
}

/** Расширение для плитки файла без превью: «PDF», «DXF» */
export const fileExt = (name: string): string => /\.([a-z0-9]{1,5})$/i.exec(name)?.[1]?.toUpperCase() ?? 'ФАЙЛ';

/** Слой «отпустите — приложим» поверх области, куда тащат файлы */
export function DropFilesOverlay({ show, children }: { show: boolean; children: ReactNode }): ReactElement | null {
  if (!show) return null;
  return (
    <div
      aria-hidden
      className="pointer-events-none absolute inset-2 z-20 grid animate-in place-items-center rounded-xl border-2 border-dashed border-ring/60 bg-background/85 text-sm font-medium backdrop-blur-sm duration-150 fade-in-0"
    >
      {children}
    </div>
  );
}
