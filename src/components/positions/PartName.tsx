// Номер и обозначение позиции. Не хватает места — многоточие в середине, хвост обозначения («.0002-01») виден
// всегда: по нему соседние позиции и различаются («НГЭН.А86.11.13.0002» и «…0002-01»). Полное имя — в подсказке.
import type { ReactElement } from 'react';
import { cn } from '@/lib/utils.ts';

/** «НГЭН.А86.11.13.0002-01» → ["НГЭН.А86.11.13", ".0002-01"]; не обозначение (нет цифр в хвосте) — без хвоста */
export function splitTail(name: string): [string, string] {
  const i = name.lastIndexOf('.');
  if (i <= 0 || name.length - i > 10 || !/\d/.test(name.slice(i))) return [name, ''];
  return [name.slice(0, i), name.slice(i)];
}

export function PartName({ index, name, off, className }: { index: number; name: string; off?: boolean; className?: string }): ReactElement {
  const [head, tail] = splitTail(name);
  // исключена — зачёркнуто только имя (номер остаётся читаемым)
  const strike = off && 'line-through decoration-muted-foreground/70';
  return (
    <span className={cn('flex min-w-0 overflow-hidden font-medium', className)} title={name}>
      <span className="mr-1 shrink-0 font-normal text-muted-foreground tabular-nums">{index}.</span>
      <span className={cn('min-w-3 truncate', strike)}>{head}</span>
      {tail && <span className={cn('shrink-0', strike)}>{tail}</span>}
    </span>
  );
}
