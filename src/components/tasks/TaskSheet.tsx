// Карточка задачи справа: заголовок и описание (правка с защитой от затирания чужой правки), свойства — колонка,
// тип, приоритет, исполнитель, вложения (кнопка, вставка Ctrl+V, перетаскивание), комментарии, журнал изменений,
// «Для агента» — задача текстом Markdown с командой для CLI.
import { useEffect, useRef, useState, type ClipboardEvent, type DragEvent, type ReactElement, type ReactNode } from 'react';
import { toast } from 'sonner';
import { ChevronRight, Download, FileText, ImagePlus, Link, MessageCircleQuestionMark, Paperclip, SearchX, Send, Trash, Upload } from 'lucide-react';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from '@/components/ui/alert-dialog.tsx';
import { Button } from '@/components/ui/button.tsx';
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@/components/ui/collapsible.tsx';
import { Kbd } from '@/components/ui/kbd.tsx';
import { Select, SelectContent, SelectItem, SelectSeparator, SelectTrigger, SelectValue } from '@/components/ui/select.tsx';
import { Sheet, SheetContent, SheetDescription, SheetFooter, SheetHeader, SheetTitle } from '@/components/ui/sheet.tsx';
import { Skeleton } from '@/components/ui/skeleton.tsx';
import { Textarea } from '@/components/ui/textarea.tsx';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip.tsx';
import { ErrorBoundary } from '@/components/common/ErrorBoundary.tsx';
import { Copy, Loader2, Pencil } from '@/components/common/icons.ts';
import { isEditable } from '@/components/common/dom.ts';
import { MOD } from '@/components/shell/useShortcuts.ts';
import { cn } from '@/lib/utils.ts';
import { ago, date, dateShort } from '@/format.ts';
import {
  DEFAULT_AGENT_NAME,
  KIND_LABEL,
  PRIORITY_LABEL,
  STATUS_LABEL,
  TASK_KINDS,
  TASK_LIMITS,
  TASK_PRIORITIES,
  TASK_STATUSES,
  taskMarkdown,
  type Task,
  type TaskFile,
  type TaskKind,
  type TaskPriority,
  type TaskStatus,
} from '@/core/tasks.ts';
import { fileUrl } from '@/tasks/api.ts';
import { addComment, moveTask, openTask, removeComment, removeFile, removeTask, saveText, updateTask, uploadFiles, useTasks } from '@/tasks/store.ts';
import { copiedFromOffice, DropFilesOverlay, fileExt, fileSize, KindIcon, NoPerson, Person, PriorityIcon, RichText, TaskStatusIcon, useAgentNames } from './shared.tsx';

const NONE = '*none*';
const isSend = (e: React.KeyboardEvent) => e.key === 'Enter' && (e.metaKey || e.ctrlKey);
const filesOf = (dt: DataTransfer | null) => [...(dt?.files ?? [])];

/** Раздел панели: заголовок (с числом) и действие справа */
function Section({ id, title, count, action, children }: { id: string; title: string; count?: number; action?: ReactNode; children: ReactNode }): ReactElement {
  return (
    <section aria-labelledby={id} className="flex flex-col gap-3">
      <div className="flex min-h-7 items-center gap-2">
        <h3 id={id} className="text-sm font-semibold tracking-tight">
          {title}
          {count ? <span className="ms-1.5 font-normal text-muted-foreground tabular-nums">{count}</span> : null}
        </h3>
        {action && <div className="ms-auto flex items-center gap-1">{action}</div>}
      </div>
      {children}
    </section>
  );
}

// ---------- заголовок и описание ----------

function TitleField({ t }: { t: Task }): ReactElement {
  const [draft, setDraft] = useState<string | null>(null);
  const base = useRef(t.title);
  const save = async () => {
    if (draft == null) return;
    const v = draft.replace(/\s+/g, ' ').trim();
    if (!v || v === t.title) return setDraft(null);
    const r = await saveText(t.id, { title: v }, { title: base.current, description: t.description });
    if (r.ok) setDraft(null);
    else if (r.conflict) {
      toast.error('Заголовок изменили, пока вы правили — показан новый', { description: `Ваш вариант: «${v}»` });
      setDraft(null);
    }
  };
  return (
    <Textarea
      value={draft ?? t.title}
      rows={1}
      maxLength={TASK_LIMITS.title}
      aria-label="Заголовок задачи"
      onFocus={() => {
        base.current = t.title;
        setDraft(t.title);
      }}
      onChange={(e) => setDraft(e.target.value.replace(/\n/g, ' '))}
      onBlur={() => void save()}
      onKeyDown={(e) => {
        if (e.key === 'Enter') {
          e.preventDefault();
          (e.target as HTMLTextAreaElement).blur();
        } else if (e.key === 'Escape') {
          e.preventDefault();
          setDraft(null);
          requestAnimationFrame(() => (e.target as HTMLTextAreaElement).blur());
        }
      }}
      className="-mx-2 min-h-0 resize-none border-transparent bg-transparent px-2 py-1 text-xl leading-snug font-semibold tracking-[-0.015em] shadow-none hover:border-transparent hover:bg-foreground/3 focus-visible:bg-card md:text-xl dark:bg-transparent dark:hover:bg-foreground/4"
    />
  );
}

function Description({ t }: { t: Task }): ReactElement {
  const [draft, setDraft] = useState<string | null>(null);
  const [conflict, setConflict] = useState<Task | null>(null);
  const base = useRef(t.description);
  const start = () => {
    base.current = t.description;
    setConflict(null);
    setDraft(t.description);
  };
  const cancel = () => {
    setDraft(null);
    setConflict(null);
  };
  const save = async () => {
    if (draft == null) return;
    if (draft.trim() === t.description.trim()) return cancel();
    const r = await saveText(t.id, { description: draft }, { title: t.title, description: base.current });
    if (r.ok) return cancel();
    if (r.conflict) {
      // свежий текст — сверху; ваш остаётся в поле, повторное сохранение заменит свежий
      base.current = r.conflict.description;
      setConflict(r.conflict);
    }
  };
  const edit =
    draft == null && t.description ? (
      <Button size="xs" variant="ghost" className="text-muted-foreground pointer-coarse:h-9" aria-label="Изменить описание" onClick={start}>
        <Pencil data-icon="inline-start" />
        Изменить
      </Button>
    ) : undefined;
  return (
    <Section id="task-desc" title="Описание" action={edit}>
      {draft == null ? (
        t.description ? (
          <RichText text={t.description} className="leading-relaxed text-foreground/90" />
        ) : (
          <button
            type="button"
            onClick={start}
            className="flex w-full items-start gap-3 rounded-xl border border-dashed border-foreground/15 px-4 py-3.5 text-left text-[13px] text-muted-foreground transition-colors outline-none hover:border-foreground/25 hover:bg-foreground/2 focus-visible:ring-2 focus-visible:ring-ring"
          >
            <Pencil aria-hidden className="mt-0.5 size-4 shrink-0" />
            Описания нет. Что не так или что нужно сделать, как проверить — так задачу сможет взять и ИИ-агент.
          </button>
        )
      ) : (
        <div className="flex flex-col gap-2">
          {conflict && (
            <div role="alert" className="flex flex-col gap-1 rounded-xl bg-warn-soft p-3 text-sm ring-1 ring-warn/25 ring-inset">
              <span className="font-medium text-warn">Пока вы правили, описание изменили. Свежая версия:</span>
              <RichText text={conflict.description || '— пусто —'} className="max-h-40 overflow-y-auto text-foreground" />
              <span className="text-muted-foreground">Ваш текст — в поле ниже. «Сохранить» заменит свежую версию вашей.</span>
            </div>
          )}
          <Textarea
            autoFocus
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            maxLength={TASK_LIMITS.description}
            rows={8}
            aria-label="Описание задачи"
            className="max-h-[50vh] min-h-32 leading-relaxed"
            onKeyDown={(e) => {
              if (isSend(e)) {
                e.preventDefault();
                void save();
              } else if (e.key === 'Escape') {
                e.preventDefault();
                cancel();
              }
            }}
          />
          <div className="flex items-center gap-2">
            <Button size="sm" className="pointer-coarse:h-9" onClick={() => void save()}>
              Сохранить
            </Button>
            <Button size="sm" variant="ghost" className="pointer-coarse:h-9" onClick={cancel}>
              Отмена
            </Button>
            <span className="ms-auto text-xs text-muted-foreground max-sm:hidden">
              <Kbd>{MOD} Enter</Kbd> — сохранить, <Kbd>Esc</Kbd> — отмена
            </span>
          </div>
        </div>
      )}
    </Section>
  );
}

// ---------- свойства ----------

// свойство читается как данные, а не как поле формы: подложка и стрелка — при наведении и фокусе
const QUIET = cn(
  'h-8 w-full border-transparent bg-transparent px-2 shadow-none hover:border-transparent hover:bg-foreground/5 data-[state=open]:bg-foreground/5 dark:bg-transparent dark:hover:bg-foreground/7',
  '[&>svg:last-child]:opacity-0 hover:[&>svg:last-child]:opacity-100 focus-visible:[&>svg:last-child]:opacity-100 data-[state=open]:[&>svg:last-child]:opacity-100 pointer-coarse:h-9 pointer-coarse:[&>svg:last-child]:opacity-100',
);

function Prop({ id, label, children }: { id: string; label: string; children: ReactNode }): ReactElement {
  return (
    <div className="flex min-h-9 items-center gap-3">
      <span id={id} className="w-24 shrink-0 text-[13px] text-muted-foreground">
        {label}
      </span>
      <div className="-ms-2 min-w-0 flex-1">{children}</div>
    </div>
  );
}

function Properties({ t }: { t: Task }): ReactElement {
  const me = useTasks((s) => s.me);
  const people = useTasks((s) => s.board?.people);
  const agents = useAgentNames();
  const names = [...new Set([...(me ? [me] : []), ...(people ?? []), DEFAULT_AGENT_NAME, ...agents, ...(t.assignee ? [t.assignee] : [])])];
  const isBot = (n: string) => agents.has(n) || n === DEFAULT_AGENT_NAME;
  return (
    <div className="grid gap-x-8 gap-y-0.5 sm:grid-cols-2">
      <Prop id="task-prop-status" label="Колонка">
        <Select value={t.status} onValueChange={(v) => moveTask(t.id, v as TaskStatus, null)}>
          <SelectTrigger aria-labelledby="task-prop-status" className={QUIET}>
            <SelectValue />
          </SelectTrigger>
          <SelectContent position="popper">
            {TASK_STATUSES.map((s) => (
              <SelectItem key={s} value={s}>
                <TaskStatusIcon status={s} />
                {STATUS_LABEL[s]}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </Prop>
      <Prop id="task-prop-kind" label="Тип">
        <Select value={t.kind} onValueChange={(v) => void updateTask(t.id, { kind: v as TaskKind })}>
          <SelectTrigger aria-labelledby="task-prop-kind" className={QUIET}>
            <SelectValue />
          </SelectTrigger>
          <SelectContent position="popper">
            {TASK_KINDS.map((k) => (
              <SelectItem key={k} value={k}>
                <KindIcon kind={k} className="size-3.5" />
                {KIND_LABEL[k]}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </Prop>
      <Prop id="task-prop-priority" label="Приоритет">
        <Select value={t.priority} onValueChange={(v) => void updateTask(t.id, { priority: v as TaskPriority })}>
          <SelectTrigger aria-labelledby="task-prop-priority" className={QUIET}>
            <SelectValue />
          </SelectTrigger>
          <SelectContent position="popper">
            {TASK_PRIORITIES.map((p) => (
              <SelectItem key={p} value={p}>
                <PriorityIcon priority={p} />
                {PRIORITY_LABEL[p]}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </Prop>
      <Prop id="task-prop-assignee" label="Исполнитель">
        <Select value={t.assignee ?? NONE} onValueChange={(v) => void updateTask(t.id, { assignee: v === NONE ? null : v })}>
          <SelectTrigger aria-labelledby="task-prop-assignee" className={cn(QUIET, !t.assignee && 'text-muted-foreground')}>
            <SelectValue />
          </SelectTrigger>
          <SelectContent position="popper">
            <SelectItem value={NONE}>
              <NoPerson size="xs" />
              Не назначен
            </SelectItem>
            <SelectSeparator />
            {names.map((n) => (
              <SelectItem key={n} value={n}>
                <Person name={n} agent={isBot(n)} size="xs" decorative />
                {n === me ? `${n} (я)` : n}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </Prop>
    </div>
  );
}

// ---------- вложения ----------

function FileTile({ t, f }: { t: Task; f: TaskFile }): ReactElement {
  const img = f.type.startsWith('image/');
  const url = fileUrl(t.id, f.id);
  return (
    <li className="group/file relative overflow-hidden rounded-xl bg-card shadow-2xs ring-1 ring-foreground/8 transition-shadow duration-150 hover:shadow-sm">
      <a href={url} target="_blank" rel="noreferrer" className="flex flex-col rounded-xl outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset" title={`${f.name} — открыть`}>
        <span className="block aspect-[16/10] overflow-hidden border-b border-foreground/5 bg-muted">
          {img ? (
            <img src={url} alt={f.name} loading="lazy" className="size-full object-cover object-top transition-transform duration-300 ease-out-soft group-hover/file:scale-[1.03]" />
          ) : (
            <span className="flex size-full flex-col items-center justify-center gap-1.5 text-muted-foreground">
              <FileText aria-hidden strokeWidth={1.5} className="size-7" />
              <span className="rounded bg-foreground/7 px-1.5 py-px text-[10px] font-semibold tracking-wide">{fileExt(f.name)}</span>
            </span>
          )}
        </span>
        <span className="flex min-w-0 flex-col gap-0.5 px-2.5 py-2">
          <span className="truncate text-xs font-medium">{f.name}</span>
          <span className="truncate text-[11px] text-muted-foreground">
            {fileSize(f.size)} · {f.author}
          </span>
        </span>
      </a>
      <div className="absolute top-1.5 right-1.5 flex gap-0.5 rounded-lg bg-card/90 p-0.5 opacity-0 shadow-sm ring-1 ring-foreground/10 backdrop-blur transition-opacity duration-150 group-focus-within/file:opacity-100 group-hover/file:opacity-100 pointer-coarse:opacity-100">
        <Button asChild size="icon-xs" variant="ghost" className="pointer-coarse:size-9" aria-label={`Скачать ${f.name}`} title="Скачать">
          <a href={fileUrl(t.id, f.id, true)} download={f.name}>
            <Download />
          </a>
        </Button>
        <Button size="icon-xs" variant="ghost" className="hover:text-destructive pointer-coarse:size-9" aria-label={`Удалить ${f.name}`} title="Удалить вложение" onClick={() => void removeFile(t.id, f.id)}>
          <Trash />
        </Button>
      </div>
    </li>
  );
}

function Files({ t, busy, upload }: { t: Task; busy: boolean; upload: (files: File[]) => void }): ReactElement {
  const input = useRef<HTMLInputElement>(null);
  const pick = () => input.current?.click();
  return (
    <Section
      id="task-files"
      title="Вложения"
      count={t.files.length}
      action={
        <Button size="xs" variant="outline" className="pointer-coarse:h-9" disabled={busy} onClick={pick}>
          {busy ? <Loader2 data-icon="inline-start" className="animate-spin" /> : <Paperclip data-icon="inline-start" />}
          {busy ? 'Загружаю…' : 'Приложить'}
        </Button>
      }
    >
      <input
        ref={input}
        type="file"
        multiple
        hidden
        onChange={(e) => {
          const fs = [...(e.target.files ?? [])];
          e.target.value = '';
          if (fs.length) upload(fs);
        }}
      />
      {t.files.length ? (
        <ul className="grid grid-cols-2 gap-2.5 sm:grid-cols-3">
          {t.files.map((f) => (
            <FileTile key={f.id} t={t} f={f} />
          ))}
        </ul>
      ) : (
        <button
          type="button"
          onClick={pick}
          disabled={busy}
          className="flex w-full items-center gap-3 rounded-xl border border-dashed border-foreground/15 px-4 py-3 text-left transition-colors outline-none hover:border-foreground/25 hover:bg-foreground/2 focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-60"
        >
          <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-card text-muted-foreground shadow-2xs ring-1 ring-foreground/8">
            <ImagePlus aria-hidden className="size-4" />
          </span>
          <span className="min-w-0">
            <span className="block text-[13px] font-medium">Перетащите файлы или выберите на компьютере</span>
            <span className="block text-xs text-muted-foreground">
              Скриншот — {MOD}+V прямо здесь; чертёж PDF или DXF — перетащите на карточку.
            </span>
          </span>
        </button>
      )}
    </Section>
  );
}

// ---------- комментарии и журнал ----------

function Comments({ t }: { t: Task }): ReactElement {
  const me = useTasks((s) => s.me);
  const agents = useAgentNames();
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const send = async () => {
    const v = text.trim();
    if (!v || busy) return;
    setBusy(true);
    const ok = await addComment(t.id, v);
    setBusy(false);
    if (ok) setText('');
  };
  return (
    <Section id="task-comments" title="Комментарии" count={t.comments.length}>
      {t.comments.length > 0 && (
        <ol className="flex flex-col gap-4">
          {t.comments.map((c) => (
            <li key={c.id} className="group/comment flex gap-3">
              <Person name={c.author} agent={c.agent || agents.has(c.author)} size="md" />
              <div className="min-w-0 flex-1">
                <div className="flex min-h-7 items-center gap-2 text-xs">
                  <span className="text-[13px] font-medium">{c.author}</span>
                  {c.agent && !/агент/i.test(c.author) && <span className="rounded-md bg-ai-soft px-1.5 py-px text-[11px] font-medium text-ai">ИИ-агент</span>}
                  <span className="text-muted-foreground" title={date(c.at)}>
                    {ago(c.at)}
                  </span>
                  {c.author === me && !c.agent && (
                    <Button
                      size="icon-xs"
                      variant="ghost"
                      className="ms-auto text-muted-foreground opacity-0 group-focus-within/comment:opacity-100 group-hover/comment:opacity-100 hover:text-destructive pointer-coarse:size-9 pointer-coarse:opacity-100"
                      aria-label="Удалить комментарий"
                      title="Удалить комментарий"
                      onClick={() => void removeComment(t.id, c.id)}
                    >
                      <Trash />
                    </Button>
                  )}
                </div>
                <RichText
                  text={c.text}
                  className={cn('mt-0.5 w-fit max-w-full rounded-xl rounded-tl-sm px-3 py-2 leading-relaxed', c.agent ? 'bg-ai-soft/70 ring-1 ring-ai/10 ring-inset' : 'bg-muted')}
                />
              </div>
            </li>
          ))}
        </ol>
      )}
      <div className="flex gap-3">
        {me ? <Person name={me} size="md" /> : <NoPerson size="md" />}
        <div className="min-w-0 flex-1 rounded-xl border border-input bg-card shadow-xs transition-[border-color,box-shadow] duration-150 focus-within:border-ring focus-within:ring-3 focus-within:ring-ring/25 hover:border-foreground/20 focus-within:hover:border-ring dark:bg-input/20">
          <Textarea
            id="task-comment"
            value={text}
            onChange={(e) => setText(e.target.value)}
            maxLength={TASK_LIMITS.comment}
            rows={2}
            placeholder={t.question ? 'Ответ агенту — после ответа задачу снова можно брать в работу' : 'Комментарий: уточнение, ответ, результат проверки…'}
            aria-label="Новый комментарий"
            className="max-h-60 min-h-14 resize-none border-0 bg-transparent px-3 pt-2.5 pb-1 shadow-none focus-visible:ring-0 dark:bg-transparent"
            onKeyDown={(e) => {
              if (isSend(e)) {
                e.preventDefault();
                void send();
              }
            }}
          />
          <div className="flex items-center gap-2 ps-3 pe-2 pb-2">
            <span className="text-xs text-muted-foreground max-sm:hidden">
              <Kbd>{MOD} Enter</Kbd> — отправить
            </span>
            <Button size="sm" className="ms-auto pointer-coarse:h-9" disabled={!text.trim() || busy} onClick={() => void send()}>
              {busy ? <Loader2 data-icon="inline-start" className="animate-spin" /> : <Send data-icon="inline-start" />}
              {t.question ? 'Ответить' : 'Отправить'}
            </Button>
          </div>
        </div>
      </div>
    </Section>
  );
}

function Journal({ t }: { t: Task }): ReactElement {
  const [open, setOpen] = useState(false);
  return (
    <Collapsible open={open} onOpenChange={setOpen} className="border-t pt-4">
      <CollapsibleTrigger className="flex items-center gap-1.5 rounded-md text-[13px] font-medium text-muted-foreground transition-colors outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring">
        <ChevronRight aria-hidden className={cn('size-4 transition-transform duration-200 ease-out-soft', open && 'rotate-90')} />
        Журнал изменений · {t.events.length}
      </CollapsibleTrigger>
      <CollapsibleContent>
        <ol className="relative mt-3 flex flex-col gap-2.5 ps-5 before:absolute before:top-2 before:bottom-2 before:left-[6px] before:w-px before:bg-foreground/12">
          {[...t.events].reverse().map((e, i) => (
            <li key={i} className="relative flex gap-3 text-xs">
              <span aria-hidden className={cn('absolute top-[5px] -left-[17px] size-[7px] rounded-full ring-2 ring-popover', e.agent ? 'bg-ai' : 'bg-foreground/30')} />
              <span className="min-w-0 flex-1 leading-relaxed">
                <span className="font-medium">{e.author}</span>
                {e.agent ? ' (агент)' : ''}
                <span className="text-muted-foreground">: {e.text}</span>
              </span>
              <span className="shrink-0 leading-relaxed text-muted-foreground tabular-nums" title={date(e.at)}>
                {dateShort(e.at)}
              </span>
            </li>
          ))}
        </ol>
      </CollapsibleContent>
    </Collapsible>
  );
}

// ---------- панель ----------

function DeleteButton({ t }: { t: Task }): ReactElement {
  return (
    <AlertDialog>
      <AlertDialogTrigger asChild>
        <Button size="sm" variant="ghost" className="text-destructive hover:bg-destructive/10 hover:text-destructive pointer-coarse:h-9">
          <Trash data-icon="inline-start" />
          Удалить
        </Button>
      </AlertDialogTrigger>
      <AlertDialogContent className="data-[size=default]:sm:max-w-md">
        <AlertDialogHeader>
          <AlertDialogTitle>Удалить задачу #{t.id}?</AlertDialogTitle>
          <AlertDialogDescription>
            «{t.title}» — вместе с комментариями и вложениями. Вернуть нельзя; если задача просто сделана, перенесите её в «Готово».
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>Отмена</AlertDialogCancel>
          <AlertDialogAction variant="destructive" onClick={() => void removeTask(t.id)}>
            Удалить
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}

const taskLink = (id: number) => new URL(`./tasks?task=${id}`, location.href).href;

async function copy(text: string, ok: string): Promise<void> {
  try {
    await navigator.clipboard.writeText(text);
    toast.success(ok);
  } catch {
    toast.error('Не удалось скопировать — браузер не дал доступ к буферу обмена');
  }
}

function Body({ t }: { t: Task }): ReactElement {
  const agents = useAgentNames();
  const [busy, setBusy] = useState(false);
  const [over, setOver] = useState(false);
  const upload = async (files: File[]) => {
    setBusy(true);
    await uploadFiles(t.id, files);
    setBusy(false);
  };
  const onPaste = (e: ClipboardEvent) => {
    const fs = filesOf(e.clipboardData);
    if (!fs.length || copiedFromOffice(e.clipboardData)) return;
    e.preventDefault();
    void upload(fs);
  };
  const onDrop = (e: DragEvent) => {
    const fs = filesOf(e.dataTransfer);
    setOver(false);
    if (!fs.length) return;
    e.preventDefault();
    void upload(fs);
  };
  const edited = t.updatedAt !== t.createdAt;
  return (
    <div
      className="relative flex min-h-0 flex-1 flex-col"
      onPaste={onPaste}
      onDragOver={(e) => {
        if (!e.dataTransfer.types.includes('Files')) return;
        e.preventDefault();
        setOver(true);
      }}
      onDragLeave={(e) => !e.currentTarget.contains(e.relatedTarget as Node | null) && setOver(false)}
      onDrop={onDrop}
    >
      <DropFilesOverlay show={over}>
        <span className="flex flex-col items-center gap-2 text-center">
          <Upload aria-hidden className="size-6 text-ring" />
          Отпустите — файлы приложатся к задаче #{t.id}
        </span>
      </DropFilesOverlay>
      <SheetHeader className="gap-2 border-b px-5 pt-4 pb-4 pe-14">
        <div className="flex min-w-0 items-center gap-2 text-xs text-muted-foreground">
          <span className="inline-flex items-center gap-1.5 font-medium text-foreground">
            <TaskStatusIcon status={t.status} />
            {STATUS_LABEL[t.status]}
          </span>
          <span aria-hidden className="text-foreground/20">
            /
          </span>
          <span className="font-medium tabular-nums">#{t.id}</span>
        </div>
        <SheetTitle className="sr-only">{t.title}</SheetTitle>
        <TitleField t={t} />
        <div className="flex flex-wrap items-center gap-x-1.5 gap-y-1 text-xs text-muted-foreground">
          <Person name={t.author} agent={t.agent || agents.has(t.author)} size="xs" />
          <span className="font-medium text-foreground/80">{t.author}</span>
          <span>· создана {date(t.createdAt)}</span>
          {edited && <span title={date(t.updatedAt)}>· изменена {ago(t.updatedAt)}</span>}
        </div>
        <SheetDescription className="sr-only">Задача #{t.id}: колонка, описание, вложения и комментарии</SheetDescription>
      </SheetHeader>
      <div className="flex min-h-0 flex-1 flex-col gap-7 overflow-y-auto px-5 pt-4 pb-6">
        <Properties t={t} />
        {t.question && (
          <div role="status" className="flex items-start gap-3 rounded-xl bg-warn-soft p-3 text-sm ring-1 ring-warn/25 ring-inset max-sm:flex-wrap">
            <MessageCircleQuestionMark aria-hidden className="mt-0.5 size-4 shrink-0 text-warn" />
            <div className="min-w-0 flex-1">
              <span className="font-medium text-warn">ИИ-агент задал вопрос и ждёт ответа.</span>{' '}
              <span className="text-foreground/80">Ответьте комментарием — вопрос снимется, и задачу снова можно будет брать в работу.</span>
            </div>
            {/* на телефоне кнопки — своей строкой под текстом, а не сжимают его в узкий столбик */}
            <div className="flex shrink-0 gap-1 max-sm:basis-full max-sm:ps-7">
              <Button size="xs" variant="outline" className="pointer-coarse:h-9" onClick={() => document.getElementById('task-comment')?.focus()}>
                Ответить
              </Button>
              <Button size="xs" variant="ghost" className="pointer-coarse:h-9" onClick={() => void updateTask(t.id, { question: false })}>
                Снять
              </Button>
            </div>
          </div>
        )}
        <Description t={t} />
        <Files t={t} busy={busy} upload={(fs) => void upload(fs)} />
        <Comments t={t} />
        <Journal t={t} />
      </div>
      <SheetFooter className="mt-0 flex-row flex-wrap items-center gap-2 border-t px-5 py-3">
        <Tooltip>
          <TooltipTrigger asChild>
            <Button
              size="sm"
              variant="outline"
              className="pointer-coarse:h-9"
              onClick={() => void copy(`${taskMarkdown(t, { url: taskLink(t.id) })}\nВзять в работу: node scripts/tasks.ts take ${t.id}\n`, 'Задача скопирована — вставьте агенту')}
            >
              <Copy data-icon="inline-start" />
              Для агента
            </Button>
          </TooltipTrigger>
          <TooltipContent>Задача текстом Markdown: вставьте в чат ИИ-агента</TooltipContent>
        </Tooltip>
        <Button size="sm" variant="ghost" className="pointer-coarse:h-9" onClick={() => void copy(taskLink(t.id), 'Ссылка на задачу скопирована')}>
          <Link data-icon="inline-start" />
          Ссылка
        </Button>
        <span className="ms-auto" />
        <DeleteButton t={t} />
      </SheetFooter>
    </div>
  );
}

export function TaskSheet(): ReactElement {
  const openId = useTasks((s) => s.openId);
  const task = useTasks((s) => s.board?.tasks.find((t) => t.id === s.openId) ?? null);
  const loaded = useTasks((s) => !!s.board);
  // задачу удалили, пока она была открыта у вас
  const [gone, setGone] = useState(false);
  useEffect(() => setGone(loaded && openId != null && !task), [loaded, openId, task]);
  const content = useRef<HTMLDivElement>(null);
  return (
    <Sheet open={openId != null} onOpenChange={(o) => !o && openTask(null)}>
      <SheetContent
        ref={content}
        side="right"
        className="gap-0 outline-none data-[side=right]:w-full data-[side=right]:sm:max-w-[720px]"
        onEscapeKeyDown={(e) => isEditable(e.target) && e.preventDefault()}
        // фокус — на саму панель, а не в заголовок: иначе он сразу выглядит как поле правки
        onOpenAutoFocus={(e) => {
          e.preventDefault();
          content.current?.focus();
        }}
      >
        {task ? (
          // задача с неожиданными данными не роняет экран — плашка «Повторить» на месте панели
          <ErrorBoundary key={task.id} scope="panel" label="Карточка задачи">
            <Body t={task} />
          </ErrorBoundary>
        ) : gone ? (
          <div className="flex flex-1 animate-fade-up flex-col items-center justify-center gap-2 p-8 text-center">
            <span className="mb-2 grid size-10 place-items-center rounded-xl bg-muted text-muted-foreground">
              <SearchX aria-hidden className="size-5" />
            </span>
            <SheetTitle>Задачи #{openId} нет</SheetTitle>
            <SheetDescription>Её удалили или номер неверный.</SheetDescription>
            <Button size="sm" variant="outline" className="mt-3" onClick={() => openTask(null)}>
              К доске
            </Button>
          </div>
        ) : (
          <div className="flex flex-col gap-3 p-5">
            <SheetTitle>Загрузка…</SheetTitle>
            <SheetDescription>Загружаем доску.</SheetDescription>
            <div className="flex flex-col gap-3 pt-2">
              <Skeleton className="h-6 w-3/4" />
              <Skeleton className="h-4 w-1/2" />
              <Skeleton className="mt-3 h-32" />
            </div>
          </div>
        )}
      </SheetContent>
    </Sheet>
  );
}
