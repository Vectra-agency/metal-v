// «В расчёте есть ошибки»: перед копированием, CSV или печатью для клиента, пока открыты замечания уровня «ошибка».
// «Вернуться к проверке» — разбор по очереди; «Всё равно …» — действие без проверки ({ force: true }).
// Гибы не проверены (задача #1) — «Всё равно …» нет: сначала «Гибы проверены» в позициях.
import { useRef, type ReactElement } from 'react';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogMedia,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog.tsx';
import { Info, OctagonAlert } from '@/components/common/icons.ts';
import { plural } from '@/format.ts';
import { closeDialog, openPosition } from '@/store/actions.ts';
import { startTriage } from '@/store/aiActions.ts';
import { useDerived } from '@/store/derived.tsx';
import { copyForClient, downloadClientCsv, printClient } from '@/store/quoteActions.ts';
import { useStore } from '@/store/store.ts';
import type { GuardAction } from '@/store/types.ts';

const FORCE_LABEL: Record<GuardAction, string> = {
  copy: 'Всё равно скопировать',
  copyTable: 'Всё равно скопировать',
  copyQuestions: 'Всё равно скопировать',
  csv: 'Всё равно скачать',
  print: 'Всё равно напечатать',
};
// куда попадут позиции без размеров
const TARGET: Record<GuardAction, string> = { copy: 'в текст', copyTable: 'в таблицу', copyQuestions: 'в текст', csv: 'в файл', print: 'в КП' };

function runForced(action: GuardAction): void {
  if (action === 'print') printClient({ force: true });
  else if (action === 'csv') downloadClientCsv({ force: true });
  else void copyForClient(action === 'copyTable' ? 'table' : action === 'copyQuestions' ? 'questions' : 'text', { force: true });
}

export function CopyGuardDialog(): ReactElement {
  const dialog = useStore((s) => s.ui.dialog);
  const d = useDerived();
  const current = dialog?.kind === 'guard' ? dialog.action : null;
  // при закрытии текст не должен меняться, пока диалог исчезает
  const last = useRef<GuardAction>('copy');
  if (current) last.current = current;
  const action = current ?? last.current;
  const bends = d.attention.open.filter((i) => i.kind === 'bendsUnchecked');
  const problems = bends.length ? bends : d.attention.open.filter((i) => i.severity === 'problem');
  const n = problems.length;
  const more = n - 3;

  return (
    <AlertDialog open={!!current} onOpenChange={(o) => !o && closeDialog()}>
      <AlertDialogContent className="data-[size=default]:sm:max-w-md">
        <AlertDialogHeader className="sm:grid-cols-[auto_1fr]">
          <AlertDialogMedia className="rounded-xl bg-danger-soft text-danger ring-1 ring-danger/15">
            <OctagonAlert />
          </AlertDialogMedia>
          <AlertDialogTitle>{bends.length ? 'Гибы не проверены — КП не выпустить' : 'В расчёте есть ошибки'}</AlertDialogTitle>
          <AlertDialogDescription>
            {bends.length
              ? `Сверьте гибы с чертежом и нажмите «Гибы проверены» — ${n} ${plural(n, 'позиция', 'позиции', 'позиций')}:`
              : `${n} ${plural(n, 'замечание', 'замечания', 'замечаний')} не разобрано:`}
          </AlertDialogDescription>
        </AlertDialogHeader>
        {n > 0 && (
          <ul className="flex flex-col divide-y divide-foreground/6 overflow-hidden rounded-xl bg-surface text-[13px] leading-snug ring-1 ring-foreground/6">
            {problems.slice(0, 3).map((i) => (
              <li key={i.id} className="flex items-start gap-2.5 px-3 py-2.5">
                <OctagonAlert aria-hidden className="mt-px size-4 shrink-0 text-danger" />
                <span className="min-w-0">{i.title}</span>
              </li>
            ))}
            {more > 0 && <li className="py-2 pr-3 pl-[2.375rem] text-muted-foreground">… ещё {more}</li>}
          </ul>
        )}
        {d.quote.unpriced > 0 && !bends.length && (
          <p className="flex items-start gap-2 text-[13px] text-muted-foreground">
            <Info aria-hidden className="mt-px size-4 shrink-0" />
            <span>Позиции без размеров попадут {TARGET[action]} как «цена уточняется» и не войдут в итог.</span>
          </p>
        )}
        {/* главное — «Вернуться к проверке»: справа на компьютере, сверху на телефоне */}
        <AlertDialogFooter className="-mx-5 -mb-5 rounded-b-2xl px-5 py-4">
          {bends.length ? (
            <AlertDialogCancel variant="outline">Закрыть</AlertDialogCancel>
          ) : (
            <AlertDialogAction
              variant="outline"
              onClick={() => {
                closeDialog();
                runForced(action);
              }}
            >
              {FORCE_LABEL[action]}
            </AlertDialogAction>
          )}
          <AlertDialogCancel
            variant="default"
            onClick={() => {
              closeDialog();
              if (bends[0]?.positionId) openPosition(bends[0].positionId, { focus: 'bendlines' });
              else startTriage();
            }}
          >
            {bends.length ? 'Проверить гибы' : 'Вернуться к проверке'}
          </AlertDialogCancel>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
