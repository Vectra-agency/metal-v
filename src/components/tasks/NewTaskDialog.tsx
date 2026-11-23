// «Новая задача»: заголовок, описание, тип, приоритет, колонка, вложения (скриншот — Ctrl+V, файлы — перетащить).
// Кто создаёт первую задачу на этом устройстве — здесь же вводит имя; дальше оно запомнено.
// Подвал с «Создать задачу» всегда на виду: прокручивается только форма.
import { useEffect, useRef, useState, type ReactElement, type ReactNode } from 'react';
import { ImagePlus, Upload, X } from 'lucide-react';
import { Button } from '@/components/ui/button.tsx';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog.tsx';
import { Input } from '@/components/ui/input.tsx';
import { Kbd } from '@/components/ui/kbd.tsx';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select.tsx';
import { Textarea } from '@/components/ui/textarea.tsx';
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group.tsx';
import { Loader2 } from '@/components/common/icons.ts';
import { MOD } from '@/components/shell/useShortcuts.ts';
import { cleanName, KIND_LABEL, PRIORITY_LABEL, STATUS_LABEL, TASK_KINDS, TASK_LIMITS, TASK_PRIORITIES, type TaskKind, type TaskPriority, type TaskStatus } from '@/core/tasks.ts';
import { createTask, pastedName, patchTasks, saveName, useTasks } from '@/tasks/store.ts';
import { NameInput } from './NameDialog.tsx';
import { copiedFromOffice, DropFilesOverlay, fileExt, fileSize, KindIcon, PriorityIcon, TaskStatusIcon } from './shared.tsx';

const STATUSES: TaskStatus[] = ['backlog', 'todo', 'doing'];
const KIND_HINT: Record<TaskKind, string> = {
  feature: 'Новая возможность, которой не было',
  improvement: 'Сделать удобнее или точнее то, что уже есть',
  bug: 'Работает не так, как должно',
};

export function NewTaskDialog(): ReactElement {
  const creating = useTasks((s) => s.creating);
  return (
    <Dialog open={!!creating} onOpenChange={(o) => !o && patchTasks({ creating: null })}>
      <DialogContent className="flex max-h-[calc(100dvh-2rem)] flex-col gap-0 overflow-hidden p-0 sm:max-w-xl">{creating && <Form status={creating.status} />}</DialogContent>
    </Dialog>
  );
}

function Field({ label, htmlFor, id, children }: { label: string; htmlFor?: string; id?: string; children: ReactNode }): ReactElement {
  return (
    <div className="flex flex-col gap-1.5">
      {htmlFor ? (
        <label htmlFor={htmlFor} className="text-[13px] font-medium">
          {label}
        </label>
      ) : (
        <span id={id} className="text-[13px] font-medium">
          {label}
        </span>
      )}
      {children}
    </div>
  );
}

/** Вложение в форме: превью картинки (или расширение файла), имя, размер, «убрать» */
function FileChip({ file, onRemove }: { file: File; onRemove: () => void }): ReactElement {
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    const u = file.type.startsWith('image/') ? URL.createObjectURL(file) : null;
    setUrl(u);
    return () => {
      if (u) URL.revokeObjectURL(u);
    };
  }, [file]);
  return (
    <li className="flex min-w-0 items-center gap-2 rounded-lg bg-card py-1 ps-1 pe-0.5 text-xs shadow-2xs ring-1 ring-foreground/8">
      {url ? (
        <img src={url} alt="" className="size-7 shrink-0 rounded-md object-cover object-top ring-1 ring-foreground/8" />
      ) : (
        <span className="grid size-7 shrink-0 place-items-center rounded-md bg-muted text-[8px] font-semibold tracking-wide text-muted-foreground">{fileExt(file.name)}</span>
      )}
      <span className="min-w-0 flex-1 truncate font-medium">{file.name}</span>
      <span className="shrink-0 text-muted-foreground tabular-nums">{fileSize(file.size)}</span>
      <Button type="button" size="icon-xs" variant="ghost" className="text-muted-foreground pointer-coarse:size-9" aria-label={`Убрать ${file.name}`} onClick={onRemove}>
        <X />
      </Button>
    </li>
  );
}

function Form({ status: initialStatus }: { status: TaskStatus }): ReactElement {
  const me = useTasks((s) => s.me);
  const [name, setName] = useState('');
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [kind, setKind] = useState<TaskKind>('improvement');
  const [priority, setPriority] = useState<TaskPriority>('normal');
  const [status, setStatus] = useState<TaskStatus>(STATUSES.includes(initialStatus) ? initialStatus : 'backlog');
  const [files, setFiles] = useState<File[]>([]);
  const [busy, setBusy] = useState(false);
  const [over, setOver] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const needName = !me;
  const ok = !!title.trim() && (!needName || !!cleanName(name)) && !busy;

  const add = (fs: File[]) => setFiles((cur) => [...cur, ...fs.map((f, i) => (f.name && f.name !== 'image.png' ? f : new File([f], pastedName(f, cur.length + i), { type: f.type })))].slice(0, TASK_LIMITS.files));
  const submit = async () => {
    if (!ok) return;
    if (needName && !saveName(name)) return;
    setBusy(true);
    const t = await createTask({ title: title.trim(), description, kind, priority, status }, files);
    if (!t) setBusy(false);
  };

  return (
    <form
      className="relative flex min-h-0 flex-1 flex-col"
      onSubmit={(e) => {
        e.preventDefault();
        void submit();
      }}
      onKeyDown={(e) => {
        if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) {
          e.preventDefault();
          void submit();
        }
      }}
      onPaste={(e) => {
        const fs = [...e.clipboardData.files];
        if (!fs.length || copiedFromOffice(e.clipboardData)) return;
        e.preventDefault();
        add(fs);
      }}
      onDragOver={(e) => {
        if (!e.dataTransfer.types.includes('Files')) return;
        e.preventDefault();
        setOver(true);
      }}
      onDragLeave={(e) => !e.currentTarget.contains(e.relatedTarget as Node | null) && setOver(false)}
      onDrop={(e) => {
        setOver(false);
        const fs = [...e.dataTransfer.files];
        if (!fs.length) return;
        e.preventDefault();
        add(fs);
      }}
    >
      <DropFilesOverlay show={over}>
        <span className="flex flex-col items-center gap-2 text-center">
          <Upload aria-hidden className="size-6 text-ring" />
          Отпустите — файлы приложатся к задаче
        </span>
      </DropFilesOverlay>

      <DialogHeader className="gap-1.5 px-5 pt-5 pb-4 pe-12">
        <DialogTitle>Новая задача</DialogTitle>
        <DialogDescription>Чем точнее описание, тем быстрее её сделают — человек или ИИ-агент.</DialogDescription>
      </DialogHeader>

      <div className="flex min-h-0 flex-1 flex-col gap-5 overflow-y-auto px-5 pt-0.5 pb-5">
        {needName && (
          <div className="rounded-xl bg-muted/60 p-3.5 ring-1 ring-foreground/5 ring-inset">
            <NameInput value={name} onChange={setName} id="new-task-me" autoFocus />
          </div>
        )}

        <Field label="Заголовок" htmlFor="new-task-title">
          <Input
            id="new-task-title"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            maxLength={TASK_LIMITS.title}
            placeholder="Коротко: что сделать или что сломалось"
            autoFocus={!needName}
            autoComplete="off"
            className="h-9"
          />
        </Field>

        <Field label="Описание" htmlFor="new-task-desc">
          <Textarea
            id="new-task-desc"
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            maxLength={TASK_LIMITS.description}
            rows={5}
            className="max-h-[40vh] min-h-28 leading-relaxed"
            placeholder={`Что сейчас и как должно быть, на каком заказе или чертеже видно, как проверить.\nСкриншот — вставьте ${MOD}+V, чертёж — перетащите сюда.`}
          />
        </Field>

        <Field label="Тип" id="new-task-kind">
          <ToggleGroup
            type="single"
            spacing={1}
            value={kind}
            onValueChange={(v) => v && setKind(v as TaskKind)}
            aria-labelledby="new-task-kind"
            className="w-full rounded-lg bg-muted p-0.5 ring-1 ring-foreground/5 ring-inset"
          >
            {TASK_KINDS.map((k) => (
              <ToggleGroupItem
                key={k}
                value={k}
                title={KIND_HINT[k]}
                className="h-8 flex-1 gap-1.5 rounded-md text-[13px] text-muted-foreground hover:bg-transparent hover:text-foreground data-[state=on]:bg-card data-[state=on]:text-foreground data-[state=on]:shadow-sm data-[state=on]:ring-1 data-[state=on]:ring-foreground/8 pointer-coarse:h-9 dark:data-[state=on]:bg-foreground/10"
              >
                <KindIcon kind={k} className="size-3.5" />
                {KIND_LABEL[k]}
              </ToggleGroupItem>
            ))}
          </ToggleGroup>
          <p className="text-xs text-muted-foreground">{KIND_HINT[kind]}</p>
        </Field>

        <div className="grid grid-cols-2 gap-3">
          <label className="flex min-w-0 flex-col gap-1.5">
            <span className="text-[13px] font-medium">Приоритет</span>
            <Select value={priority} onValueChange={(v) => setPriority(v as TaskPriority)}>
              <SelectTrigger className="h-9 w-full">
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
          </label>
          <label className="flex min-w-0 flex-col gap-1.5">
            <span className="text-[13px] font-medium">Колонка</span>
            <Select value={status} onValueChange={(v) => setStatus(v as TaskStatus)}>
              <SelectTrigger className="h-9 w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent position="popper">
                {STATUSES.map((s) => (
                  <SelectItem key={s} value={s}>
                    <TaskStatusIcon status={s} />
                    {STATUS_LABEL[s]}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </label>
        </div>
        {status === 'todo' && <p className="-mt-3 text-xs text-muted-foreground">Из «К работе» задачу может взять ИИ-агент — опишите её так, чтобы вопросов не осталось.</p>}

        <Field label="Вложения" id="new-task-files">
          <button
            type="button"
            onClick={() => input.current?.click()}
            className="flex w-full items-center gap-3 rounded-xl border border-dashed border-foreground/15 px-3.5 py-3 text-left transition-colors outline-none hover:border-foreground/25 hover:bg-foreground/2 focus-visible:ring-2 focus-visible:ring-ring"
          >
            <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-card text-muted-foreground shadow-2xs ring-1 ring-foreground/8">
              <ImagePlus aria-hidden className="size-4" />
            </span>
            <span className="min-w-0">
              <span className="block text-[13px] font-medium">Приложить</span>
              <span className="block text-xs text-muted-foreground">Скриншот ({MOD}+V), чертёж PDF или DXF, на котором видна проблема. Большие картинки сожмём.</span>
            </span>
          </button>
          <input
            ref={input}
            type="file"
            multiple
            hidden
            onChange={(e) => {
              add([...(e.target.files ?? [])]);
              e.target.value = '';
            }}
          />
          {files.length > 0 && (
            <ul className="mt-1 grid gap-1.5 sm:grid-cols-2">
              {files.map((f, i) => (
                <FileChip key={i} file={f} onRemove={() => setFiles((cur) => cur.filter((_, k) => k !== i))} />
              ))}
            </ul>
          )}
        </Field>
      </div>

      <DialogFooter className="mx-0 mb-0 flex-row items-center rounded-b-2xl px-5 py-3.5">
        <span className="me-auto text-xs text-muted-foreground max-sm:hidden">
          <Kbd>{MOD} Enter</Kbd> — создать
        </span>
        <Button type="button" variant="ghost" className="max-sm:flex-1 pointer-coarse:h-9" onClick={() => patchTasks({ creating: null })}>
          Отмена
        </Button>
        <Button type="submit" className="max-sm:flex-1 pointer-coarse:h-9" disabled={!ok}>
          {busy && <Loader2 data-icon="inline-start" className="animate-spin" />}
          {busy ? 'Создаю…' : 'Создать задачу'}
        </Button>
      </DialogFooter>
    </form>
  );
}
