// Сегментированный переключатель (вид чертежа, страница PDF): выбранный вариант — светлая «приподнятая» плашка на
// сером треке, заметная в обеих темах. Клавиатура — как у группы переключателей: стрелки по вариантам, Пробел — выбрать.
import type { ReactElement, ReactNode } from 'react';
import { ToggleGroup as ToggleGroupPrimitive } from 'radix-ui';
import { cn } from '@/lib/utils.ts';

export interface SegmentedItem<T extends string> {
  value: T;
  label: ReactNode;
}

export interface SegmentedProps<T extends string> {
  value: T;
  onChange: (v: T) => void;
  items: SegmentedItem<T>[];
  label: string; // aria-label группы
  className?: string;
}

export function Segmented<T extends string>({ value, onChange, items, label, className }: SegmentedProps<T>): ReactElement {
  return (
    <ToggleGroupPrimitive.Root
      type="single"
      value={value}
      onValueChange={(v) => {
        const item = items.find((x) => x.value === v);
        if (item) onChange(item.value);
      }}
      aria-label={label}
      className={cn('inline-flex h-8 shrink-0 items-center gap-0.5 rounded-lg bg-muted p-0.5 ring-1 ring-foreground/6 ring-inset', className)}
    >
      {items.map((it) => (
        <ToggleGroupPrimitive.Item
          key={it.value}
          value={it.value}
          className={cn(
            'focus-ring inline-flex h-7 items-center justify-center rounded-md px-2.5 text-[13px] font-medium whitespace-nowrap text-muted-foreground',
            'transition-[color,background-color,box-shadow] duration-150 ease-out-soft hover:text-foreground',
            'data-[state=on]:bg-card data-[state=on]:text-foreground data-[state=on]:shadow-xs data-[state=on]:ring-1 data-[state=on]:ring-foreground/8',
            'dark:data-[state=on]:bg-foreground/12 dark:data-[state=on]:ring-foreground/10',
          )}
        >
          {it.label}
        </ToggleGroupPrimitive.Item>
      ))}
    </ToggleGroupPrimitive.Root>
  );
}
