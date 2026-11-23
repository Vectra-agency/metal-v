// «Как вас зовут?»: имя подписывает задачи, комментарии и переносы на общей доске. Спрашиваем при первой записи
// (в диалоге новой задачи — полем прямо в форме) и запоминаем на этом устройстве; сменить — кнопкой с именем в шапке.
import { useState, type ReactElement } from 'react';
import { UserRound } from 'lucide-react';
import { Button } from '@/components/ui/button.tsx';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog.tsx';
import { Input } from '@/components/ui/input.tsx';
import { cn } from '@/lib/utils.ts';
import { cleanName, TASK_LIMITS } from '@/core/tasks.ts';
import { cancelNaming, saveName, useTasks } from '@/tasks/store.ts';
import { Person } from './shared.tsx';

// подвал окна — во всю ширину: у содержимого окна поля p-5
export const DIALOG_FOOTER = '-mx-5 -mb-5 rounded-b-2xl px-5 py-3.5';

/** Поле имени (кружок с инициалами — как вас увидят на доске) и «Это я: …» — люди, которые уже писали на доску */
export function NameInput({ value, onChange, autoFocus, id = 'task-me' }: { value: string; onChange: (v: string) => void; autoFocus?: boolean; id?: string }): ReactElement {
  const people = useTasks((s) => s.board?.people ?? null);
  const me = useTasks((s) => s.me);
  const pick = (people ?? []).filter((p) => p !== me).slice(0, 6);
  const name = cleanName(value);
  return (
    <div className="flex flex-col gap-2">
      <label htmlFor={id} className="text-[13px] font-medium">
        Как вас зовут?
      </label>
      <div className="relative">
        <span className="pointer-events-none absolute top-1/2 left-2 flex -translate-y-1/2">
          {name ? (
            <Person name={name} />
          ) : (
            <span className="grid size-5 place-items-center rounded-full bg-muted text-muted-foreground">
              <UserRound aria-hidden className="size-3" />
            </span>
          )}
        </span>
        <Input
          id={id}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          maxLength={TASK_LIMITS.name}
          autoComplete="name"
          placeholder="Например, Григорий"
          autoFocus={autoFocus}
          className="h-9 ps-9"
        />
      </div>
      {pick.length > 0 && (
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="me-0.5 text-xs text-muted-foreground">Это я:</span>
          {pick.map((p) => {
            const on = name === p;
            return (
              <Button
                key={p}
                type="button"
                size="xs"
                variant={on ? 'secondary' : 'outline'}
                aria-pressed={on}
                className={cn('h-7 rounded-full ps-1 pe-2.5 pointer-coarse:h-9', on && 'ring-1 ring-ring/50')}
                onClick={() => onChange(p)}
              >
                <Person name={p} decorative />
                {p}
              </Button>
            );
          })}
        </div>
      )}
      <p className="text-xs text-muted-foreground">Имя увидят все на доске. Запомним на этом устройстве — больше не спросим.</p>
    </div>
  );
}

export function NameDialog(): ReactElement {
  const open = useTasks((s) => s.naming);
  const me = useTasks((s) => s.me);
  return (
    <Dialog open={open} onOpenChange={(o) => !o && cancelNaming()}>
      <DialogContent className="sm:max-w-md">{open && <Form initial={me} />}</DialogContent>
    </Dialog>
  );
}

function Form({ initial }: { initial: string }): ReactElement {
  const [name, setName] = useState(initial);
  const ok = !!cleanName(name);
  return (
    <form
      className="flex flex-col gap-5"
      onSubmit={(e) => {
        e.preventDefault();
        saveName(name);
      }}
    >
      <DialogHeader className="gap-1.5 pe-6">
        <DialogTitle>{initial ? 'Сменить имя' : 'Представьтесь'}</DialogTitle>
        <DialogDescription>Учётных записей нет — вход по общему паролю, поэтому на доске подписываемся именем.</DialogDescription>
      </DialogHeader>
      <NameInput value={name} onChange={setName} autoFocus />
      <DialogFooter className={DIALOG_FOOTER}>
        <Button type="button" variant="ghost" className="pointer-coarse:h-9" onClick={cancelNaming}>
          Отмена
        </Button>
        <Button type="submit" className="pointer-coarse:h-9" disabled={!ok}>
          Сохранить
        </Button>
      </DialogFooter>
    </form>
  );
}
