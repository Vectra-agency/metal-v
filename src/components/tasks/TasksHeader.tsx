// Шапка экрана задач: марка, «← Расчёт» (заказ остаётся как был, анализ ИИ идёт дальше), название доски и число
// задач, кто вы на доске, тема и выход.
import type { ReactElement } from 'react';
import { ArrowLeft, LogOut, SunMoon, UserRound } from 'lucide-react';
import { Button } from '@/components/ui/button.tsx';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuShortcut,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu.tsx';
import { useTheme, type Theme } from '@/components/ui/theme.ts';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip.tsx';
import { BrandMark } from '@/components/common/BrandMark.tsx';
import { Ellipsis } from '@/components/common/icons.ts';
import { logout } from '@/history/api.ts';
import { getState, useStore } from '@/store/store.ts';
import { goCalc, patchTasks, useTasks } from '@/tasks/store.ts';
import { Person } from './shared.tsx';

const THEMES: { id: Theme; label: string }[] = [
  { id: 'light', label: 'Светлая' },
  { id: 'dark', label: 'Тёмная' },
  { id: 'system', label: 'Как в системе' },
];

export function TasksHeader(): ReactElement {
  const me = useTasks((s) => s.me);
  const total = useTasks((s) => s.board?.tasks.length ?? null);
  const auth = useStore((s) => s.history.auth.enabled);
  const { theme, setTheme } = useTheme();
  const back = () => {
    const tab = getState().ui.tab;
    goCalc(tab === 'positions' ? '' : `#${tab}`);
  };
  // полоса — как у шапки калькулятора (shell/Header): полупрозрачная, со знаком и косой чертой между частями пути
  return (
    <header className="sticky top-0 z-40 shrink-0 border-b border-foreground/7 bg-background/80 backdrop-blur-md backdrop-saturate-150 supports-backdrop-filter:bg-background/70">
      <div className="flex h-14 items-center gap-1 px-4 md:gap-1.5 lg:px-6">
        <BrandMark size={24} className="me-1 md:hidden" />
        <BrandMark className="me-1 max-md:hidden" />
        <Tooltip>
          <TooltipTrigger asChild>
            <Button variant="ghost" onClick={back} className="text-muted-foreground hover:text-foreground max-sm:px-2 pointer-coarse:h-9">
              <ArrowLeft data-icon="inline-start" />
              Расчёт
            </Button>
          </TooltipTrigger>
          <TooltipContent>К расчёту — заказ на месте, анализ ИИ идёт дальше</TooltipContent>
        </Tooltip>
        <svg aria-hidden width="14" height="24" viewBox="0 0 14 24" className="shrink-0 text-foreground/15">
          <path d="M10 4 4 20" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
        </svg>
        <h1 className="flex min-w-0 items-baseline gap-2 ps-1.5 text-[0.9375rem] font-semibold tracking-[-0.01em]">
          <span className="truncate">
            <span className="sm:hidden">Задачи</span>
            <span className="max-sm:hidden">Задачи и доработки</span>
          </span>
          {total != null && <span className="text-[13px] font-medium text-muted-foreground tabular-nums">{total}</span>}
        </h1>
        <div className="ms-auto flex min-w-0 items-center gap-1">
          <Tooltip>
            <TooltipTrigger asChild>
              <Button variant="ghost" className="min-w-0 max-sm:px-1.5 pointer-coarse:h-9" onClick={() => patchTasks({ naming: true })}>
                {me ? <Person name={me} /> : <UserRound data-icon="inline-start" />}
                <span className="truncate max-sm:sr-only">{me || 'Представиться'}</span>
              </Button>
            </TooltipTrigger>
            <TooltipContent>{me ? 'Ваше имя на доске — сменить' : 'Представиться: имя подписывает задачи и комментарии'}</TooltipContent>
          </Tooltip>
          <DropdownMenu>
            <Tooltip>
              <TooltipTrigger asChild>
                <DropdownMenuTrigger asChild>
                  <Button variant="ghost" size="icon" className="pointer-coarse:size-9" aria-label="Ещё">
                    <Ellipsis />
                  </Button>
                </DropdownMenuTrigger>
              </TooltipTrigger>
              <TooltipContent>Ещё</TooltipContent>
            </Tooltip>
            <DropdownMenuContent align="end" className="w-auto min-w-56">
              <DropdownMenuSub>
                <DropdownMenuSubTrigger>
                  <SunMoon aria-hidden />
                  Тема
                </DropdownMenuSubTrigger>
                <DropdownMenuSubContent>
                  <DropdownMenuRadioGroup value={theme} onValueChange={(v) => setTheme(v as Theme)}>
                    {THEMES.map((t) => (
                      <DropdownMenuRadioItem key={t.id} value={t.id}>
                        {t.label}
                      </DropdownMenuRadioItem>
                    ))}
                  </DropdownMenuRadioGroup>
                </DropdownMenuSubContent>
              </DropdownMenuSub>
              {auth && (
                <>
                  <DropdownMenuSeparator />
                  <DropdownMenuItem onSelect={() => void logout()}>
                    <LogOut aria-hidden />
                    Выйти
                    <DropdownMenuShortcut className="tracking-normal">пароль спросим снова</DropdownMenuShortcut>
                  </DropdownMenuItem>
                </>
              )}
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </div>
    </header>
  );
}
