// «Не найдено в файле»: жёлтая пунктирная рамка, значок «?» и подсказка — одинаково у всех полей.
// Здесь же общие классы состояний поля: изменено ИИ и «тихое» поле таблицы.
import { useId, type ReactElement, type ReactNode } from 'react';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip.tsx';
import { CircleHelp } from './icons.ts';

export const GUESSED_HINT = 'Не найдено в файле — стоит значение по умолчанию. Проверьте.';
/** Классы поля с угаданным значением */
export const GUESSED_CLASS = 'border-dashed border-guessed bg-guessed-soft dark:bg-guessed-soft';
/** Классы поля со значением, изменённым ИИ */
export const AI_CLASS = 'border-ai';

/** Тихое поле в таблице: без рамки, фона и тени, пока строку не навели (group/row) и поле не в фокусе, — строка
 *  читается как данные, а не как форма. На сенсорном экране наведения нет — там рамка видна всегда.
 *  Угаданное и изменённое ИИ значение тихим не бывает: его рамка должна быть видна сразу. */
export const QUIET_CLASS = [
  'border-transparent bg-transparent shadow-none dark:bg-transparent',
  'group-hover/row:border-input group-hover/row:bg-card dark:group-hover/row:bg-input/20',
  'focus-within:bg-card dark:focus-within:bg-input/20',
  'data-[state=open]:border-ring data-[state=open]:bg-card dark:data-[state=open]:bg-input/20',
  'pointer-coarse:border-input pointer-coarse:bg-card dark:pointer-coarse:bg-input/20',
].join(' ');

/** Стрелка списка у тихого поля (классы самой стрелки; кнопка — group/quiet): появляется вместе с рамкой —
 *  наведение на строку, фокус с клавиатуры на самом поле */
export const QUIET_CHEVRON =
  'opacity-0 transition-opacity duration-150 group-hover/row:opacity-100 group-focus-visible/quiet:opacity-100 pointer-coarse:opacity-100';

/** То же для стрелки, которую рисует сам Select (последний svg кнопки) — классы кнопки; открыт список — видна */
export const QUIET_CHEVRON_CHILD = [
  '[&>svg:last-child]:opacity-0 [&>svg:last-child]:transition-opacity [&>svg:last-child]:duration-150',
  'group-hover/row:[&>svg:last-child]:opacity-100 focus-visible:[&>svg:last-child]:opacity-100',
  'data-[state=open]:[&>svg:last-child]:opacity-100 pointer-coarse:[&>svg:last-child]:opacity-100',
].join(' ');

export function GuessedIcon({ className }: { className?: string }): ReactElement {
  return <CircleHelp aria-hidden className={className ?? 'size-3 shrink-0 text-guessed'} />;
}

/** Подсказка над полем, если значение угадано; иначе — само поле без обёртки */
export function GuessedTooltip({ guessed, children }: { guessed?: boolean; children: ReactElement }): ReactNode {
  if (!guessed) return children;
  return (
    <Tooltip>
      <TooltipTrigger asChild>{children}</TooltipTrigger>
      <TooltipContent>{GUESSED_HINT}</TooltipContent>
    </Tooltip>
  );
}

/** Скрытое пояснение для экранного диктора (id → aria-describedby) */
export function useGuessedDescription(guessed?: boolean): { id: string | undefined; node: ReactNode } {
  const id = useId();
  if (!guessed) return { id: undefined, node: null };
  return {
    id,
    node: (
      <span id={id} className="sr-only">
        {GUESSED_HINT}
      </span>
    ),
  };
}
