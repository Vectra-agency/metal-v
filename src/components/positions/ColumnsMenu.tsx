// «Колонки»: какие столбцы таблицы позиций показывать (выбор сохраняется в браузере).
import type { ReactElement } from 'react';
import { Button } from '@/components/ui/button.tsx';
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu.tsx';
import { Columns3 } from '@/components/common/icons.ts';
import { setColumn } from '@/store/actions.ts';
import { useStore } from '@/store/store.ts';
import { COLUMN_LABEL } from './columns.ts';

export function ColumnsMenu(): ReactElement {
  const columns = useStore((s) => s.ui.columns);
  const shown = COLUMN_LABEL.filter((c) => columns[c.id]).length;
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="ghost" size="sm" className="text-muted-foreground hover:text-foreground aria-expanded:text-foreground">
          <Columns3 />
          Колонки
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-80">
        <DropdownMenuLabel className="flex items-center justify-between">
          Показывать в таблице
          <span className="font-normal tabular-nums">
            {shown} из {COLUMN_LABEL.length}
          </span>
        </DropdownMenuLabel>
        <DropdownMenuSeparator />
        {COLUMN_LABEL.map(({ id, label, icon: Icon }) => (
          <DropdownMenuCheckboxItem
            key={id}
            checked={columns[id]}
            onCheckedChange={(on) => setColumn(id, on === true)}
            onSelect={(e) => e.preventDefault()} // меню не закрывается: можно отметить несколько
            className="gap-2 py-1.5"
          >
            <Icon aria-hidden className="text-muted-foreground" />
            {label}
          </DropdownMenuCheckboxItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
