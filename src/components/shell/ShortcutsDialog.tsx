// «Горячие клавиши» (ui-spec §2.18): ровно клавиши приложения, по месту действия; слева — что делает (и где, если
// уже группы), справа — клавиши. На macOS — ⌘ вместо Ctrl.
import type { ReactElement, ReactNode } from 'react';
import { Keyboard } from 'lucide-react';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog.tsx';
import { Kbd, KbdGroup } from '@/components/ui/kbd.tsx';
import { closeDialog } from '@/store/actions.ts';
import { useStore } from '@/store/store.ts';
import { MOD } from './useShortcuts.ts';

/** Клавиши подряд — сочетание; «/» между ними (не первой) — «или» */
const keys = (...k: string[]): ReactNode => (
  <KbdGroup>
    {k.map((x, i) =>
      x === '/' && i > 0 ? (
        <span key={i} className="px-0.5 text-xs text-muted-foreground">
          /
        </span>
      ) : (
        <Kbd key={i}>{x}</Kbd>
      ),
    )}
  </KbdGroup>
);

interface Row {
  keys: ReactNode;
  what: string;
  where?: string; // уточнение места внутри группы
}

const GROUPS: { title: string; rows: Row[] }[] = [
  {
    title: 'Везде',
    rows: [
      { keys: keys(MOD, 'O'), what: 'Выбрать файлы' },
      { keys: keys(MOD, 'P'), what: 'Печать КП' },
      { keys: keys('?'), what: 'Эта справка', where: 'вне полей ввода' },
    ],
  },
  {
    title: 'Экран расчёта',
    rows: [
      { keys: keys('/'), what: 'Вкладка «Позиции» и поиск', where: 'вне полей ввода' },
      { keys: keys('↑', '↓', 'Enter', 'Пробел'), what: 'Перейти по строкам / открыть карточку / отметить', where: 'строка таблицы в фокусе' },
      { keys: keys('Enter', '/', 'Esc'), what: 'Применить и перейти вниз по столбцу / вернуть как было', where: 'число в таблице' },
    ],
  },
  {
    title: 'Карточка позиции и разбор замечаний',
    rows: [
      { keys: keys('↑', '/', '↓'), what: 'Соседняя позиция; при разборе — предыдущее / следующее замечание', where: 'карточка позиции (не в поле ввода)' },
      { keys: keys('J', '/', 'K'), what: 'Следующее / предыдущее замечание', where: 'разбор замечаний' },
    ],
  },
  {
    title: 'Панель или окно',
    rows: [{ keys: keys('Esc'), what: 'Сначала вернуть значение поля, затем закрыть; заканчивает разбор замечаний' }],
  },
  {
    title: 'Пустой экран и экран обработки',
    rows: [{ keys: keys(MOD, 'V'), what: 'Текст — в «Заявку клиента», файлы — в заказ' }],
  },
];

export function ShortcutsDialog(): ReactElement | null {
  const open = useStore((s) => s.ui.dialog?.kind === 'shortcuts');
  if (!open) return null;
  return (
    <Dialog open onOpenChange={(o) => !o && closeDialog()}>
      <DialogContent className="gap-0 p-0 sm:max-w-xl">
        <DialogHeader className="flex-row items-start gap-3 border-b px-5 pt-5 pr-12 pb-4">
          <span aria-hidden className="grid size-10 shrink-0 place-items-center rounded-xl bg-surface text-foreground/75 ring-1 ring-foreground/[0.06] ring-inset">
            <Keyboard className="size-5" />
          </span>
          <div className="flex flex-col gap-1">
            <DialogTitle className="text-lg tracking-[-0.015em]">Горячие клавиши</DialogTitle>
            <DialogDescription className="text-[0.8125rem]">Других клавиш-букв нет — печатать в полях можно спокойно.</DialogDescription>
          </div>
        </DialogHeader>
        <div className="max-h-[calc(100dvh-11rem)] overflow-y-auto px-5 pt-1 pb-4">
          {GROUPS.map((g) => (
            <section key={g.title} className="pt-4">
              <h3 className="mb-1 label-caps">{g.title}</h3>
              <ul className="flex flex-col">
                {g.rows.map((r) => (
                  <li key={r.what} className="flex items-start justify-between gap-6 border-b border-foreground/[0.05] py-2 last:border-b-0">
                    <div className="min-w-0">
                      <div className="text-sm text-pretty">{r.what}</div>
                      {r.where && <div className="mt-0.5 text-xs text-muted-foreground">{r.where}</div>}
                    </div>
                    <div className="shrink-0 pt-px">{r.keys}</div>
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </div>
      </DialogContent>
    </Dialog>
  );
}
