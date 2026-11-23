// «ИИ-агенты»: как подключить доску к агентам, которые работают с кодом локально (CLI scripts/tasks.ts
// и навык Claude Code .claude/skills/tasks). Команды — с кнопкой «Скопировать».
import { useEffect, useRef, useState, type ReactElement, type ReactNode } from 'react';
import { toast } from 'sonner';
import { Bot } from 'lucide-react';
import { Button } from '@/components/ui/button.tsx';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog.tsx';
import { Check, Copy } from '@/components/common/icons.ts';
import { cn } from '@/lib/utils.ts';
import { patchTasks, useTasks } from '@/tasks/store.ts';

const PROD = 'https://metal.vectra-agency.tech';

function Cmd({ children }: { children: string }): ReactElement {
  const [copied, setCopied] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);
  return (
    <div className="flex items-center gap-1 rounded-lg bg-muted/70 py-1 ps-3 pe-1 font-mono text-[12.5px] ring-1 ring-foreground/6 ring-inset">
      <span aria-hidden className="text-muted-foreground select-none">
        $
      </span>
      <code className="min-w-0 flex-1 overflow-x-auto py-0.5 whitespace-pre">{children}</code>
      <Button
        size="icon-xs"
        variant="ghost"
        className={cn('shrink-0 text-muted-foreground pointer-coarse:size-9', copied && 'text-ok hover:text-ok')}
        aria-label={`Скопировать: ${children}`}
        title={copied ? 'Скопировано' : 'Скопировать'}
        onClick={() =>
          void navigator.clipboard.writeText(children).then(
            () => {
              toast.success('Команда скопирована');
              setCopied(true);
              clearTimeout(timer.current);
              timer.current = setTimeout(() => setCopied(false), 1500);
            },
            () => toast.error('Не удалось скопировать'),
          )
        }
      >
        {copied ? <Check /> : <Copy />}
      </Button>
    </div>
  );
}

const Code = ({ children }: { children: string }) => <code className="rounded-md bg-foreground/6 px-1 py-px font-mono text-[0.92em] text-foreground">{children}</code>;

function Step({ n, title, children }: { n: number; title: string; children: ReactNode }): ReactElement {
  return (
    // линия от кружка к следующему шагу — путь по шагам; у последнего её нет
    <li className="relative flex gap-3 pb-5 last:pb-0 [&:not(:last-child)]:before:absolute [&:not(:last-child)]:before:top-7 [&:not(:last-child)]:before:bottom-1 [&:not(:last-child)]:before:left-3 [&:not(:last-child)]:before:w-px [&:not(:last-child)]:before:bg-border">
      <span className="grid size-6 shrink-0 place-items-center rounded-full bg-card text-xs font-semibold text-foreground tabular-nums shadow-2xs ring-1 ring-foreground/12">{n}</span>
      <div className="flex min-w-0 flex-1 flex-col gap-2 pt-0.5">
        <span className="text-sm font-medium">{title}</span>
        {children}
      </div>
    </li>
  );
}

export function AgentDialog(): ReactElement {
  const open = useTasks((s) => s.agentHelp);
  const origin = typeof location === 'undefined' ? PROD : location.origin;
  const urlFlag = origin === PROD ? '' : ` --url ${origin}`;
  return (
    <Dialog open={open} onOpenChange={(o) => patchTasks({ agentHelp: o })}>
      {/* grid-cols-1 (minmax(0,1fr)): длинная команда прокручивается в своей строке, а не раздвигает окно на телефоне */}
      <DialogContent className="max-h-[calc(100dvh-2rem)] grid-cols-1 gap-5 overflow-y-auto sm:max-w-xl">
        <DialogHeader className="flex-row items-start gap-3.5 pe-6">
          <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-ai-soft text-ai ring-1 ring-ai/15 ring-inset">
            <Bot aria-hidden className="size-5" />
          </span>
          <div className="flex min-w-0 flex-col gap-1.5">
            <DialogTitle>ИИ-агенты и доска</DialogTitle>
            <DialogDescription>
              Агент работает с кодом на вашем компьютере: забирает задачу из «К работе», делает её в отдельной ветке и возвращает в «На проверке» с отчётом в
              комментарии.
            </DialogDescription>
          </div>
        </DialogHeader>
        <ol className="flex flex-col rounded-xl p-0.5">
          <Step n={1} title="Один раз: войти из папки проекта (calc)">
            <Cmd>{`npm run tasks -- login${urlFlag}`}</Cmd>
            <p className="text-xs text-muted-foreground">Спросит пароль сайта; вход на 30 дней хранится в .tasks/ (в git не попадает).</p>
          </Step>
          <Step n={2} title="Claude Code: взять задачу">
            <Cmd>/tasks</Cmd>
            <p className="text-xs leading-relaxed text-muted-foreground">
              Следующая задача из «К работе» (срочные — раньше). Конкретная — <Code>/tasks 12</Code>. Разбирать очередь, пока не кончится, — <Code>/loop /tasks</Code>.
            </p>
          </Step>
          <Step n={3} title="Любой другой агент (Codex, Cursor…)">
            <Cmd>npm run tasks -- pull</Cmd>
            <p className="text-xs leading-relaxed text-muted-foreground">
              Доска — в .tasks/BOARD.md, по файлу на задачу, вложения рядом. Дальше <Code>next</Code>, <Code>take</Code>, <Code>ask</Code>, <Code>review</Code> — список:{' '}
              <Code>npm run tasks -- help</Code>.
            </p>
          </Step>
          <Step n={4} title="Вопросы и проверка">
            <p className="text-[13px] leading-relaxed text-muted-foreground">
              Если агенту что-то неясно, он спрашивает в комментарии — на карточке появится «Агент ждёт ответа». Ответьте комментарием, и задачу снова можно брать.
              Сделанное агент переносит в «На проверке»: выкладка на сайт (push в main) — только после вашей проверки.
            </p>
          </Step>
        </ol>
      </DialogContent>
    </Dialog>
  );
}
