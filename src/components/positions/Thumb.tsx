// Эскиз детали в списке позиций: плашка одного размера (bg-surface), контур по центру; контура нет — значок.
import type { ReactElement } from 'react';
import { ImageOff } from 'lucide-react';
import { PartPreview } from '@/components/common/PartPreview.tsx';
import { cn } from '@/lib/utils.ts';
import type { Preview } from '@/order.ts';

export interface ThumbProps {
  preview?: Preview;
  off?: boolean; // позиция исключена — эскиз приглушён
  size?: 'sm' | 'lg'; // sm — строка таблицы (36×40), lg — карточка на телефоне (48×52)
  className?: string;
}

export function Thumb({ preview, off, size = 'sm', className }: ThumbProps): ReactElement {
  const has = !!preview?.outer.length;
  return (
    <div
      className={cn(
        'grid shrink-0 place-items-center rounded-lg bg-surface ring-1 ring-foreground/6 ring-inset transition-opacity',
        size === 'sm' ? 'h-9 w-10' : 'h-12 w-13',
        off && 'opacity-45 grayscale',
        className,
      )}
    >
      {has ? (
        <PartPreview preview={preview} className={size === 'sm' ? 'h-7 w-8' : 'h-9 w-10'} />
      ) : (
        <>
          <ImageOff aria-hidden className="size-4 text-muted-foreground/60" />
          <span className="sr-only">нет контура</span>
        </>
      )}
    </div>
  );
}
