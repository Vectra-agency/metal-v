// Перетаскивание файлов и папок в любое место окна (ui-spec §2.3). Пустой заказ или экран обработки — одна зона;
// непустой заказ — две половины: «Добавить к заказу» (слева) и «Новый заказ» (справа, с «Вернуть» 15 с).
// Окно под слоем размыто; зона под курсором — сплошная рамка и приподнята, другая — приглушена.
import type { ReactElement } from 'react';
import { cn } from '@/lib/utils.ts';
import { FilePlus2, FileUp, FolderPlus } from '@/components/common/icons.ts';
import { useStore } from '@/store/store.ts';
import { useFileDrop, type DropHalf } from './useFileDrop.ts';

/** Значок зоны: плитка с тенью */
function Tile({ active, children }: { active: boolean; children: ReactElement }): ReactElement {
  return (
    <span
      aria-hidden
      className={cn(
        'grid size-16 place-items-center rounded-2xl bg-card ring-1 ring-foreground/10 transition-[translate,box-shadow] duration-200 ease-out-soft [&_svg]:size-7',
        active ? '-translate-y-1 shadow-xl' : 'shadow-md',
      )}
    >
      {children}
    </span>
  );
}

function Half({ side, active, icon, title, sub }: { side: DropHalf; active: boolean; icon: ReactElement; title: string; sub: string }): ReactElement {
  return (
    <div
      data-half={side}
      className={cn(
        'grid place-items-center rounded-3xl border-2 p-6 text-center transition-[background-color,border-color,opacity,scale] duration-200 ease-out-soft',
        active
          ? 'scale-100 border-solid border-foreground/45 bg-card/90 shadow-2xl'
          : 'scale-[0.985] border-dashed border-foreground/15 bg-card/35 opacity-75',
      )}
    >
      <div className="flex max-w-sm flex-col items-center gap-3">
        <Tile active={active}>{icon}</Tile>
        <div className="mt-1 text-lg font-semibold tracking-[-0.01em] text-balance">{title}</div>
        <div className="text-sm text-balance text-muted-foreground">{sub}</div>
      </div>
    </div>
  );
}

export function DropOverlay(): ReactElement | null {
  const { active, half } = useFileDrop();
  const hasPositions = useStore((s) => s.order.positions.length > 0);
  const processing = useStore((s) => s.pipeline.processing);
  const title = useStore((s) => s.order.title.trim());
  if (!active) return null;
  const split = hasPositions && !processing;
  return (
    <div
      className="pointer-events-none fixed inset-0 z-60 flex flex-col bg-background/75 p-4 backdrop-blur-md duration-150 animate-in fade-in-0 sm:p-6"
      role="status"
      aria-live="polite"
    >
      {split ? (
        <>
          <p className="mb-3 text-center text-sm text-muted-foreground sm:mb-4">Отпустите файлы над нужной половиной окна</p>
          <div className="grid min-h-0 flex-1 grid-cols-2 gap-3 sm:gap-6">
            <Half
              side="left"
              active={half === 'left'}
              icon={<FilePlus2 />}
              title={title ? `Добавить к заказу «${title}»` : 'Добавить к текущему заказу'}
              sub="Пересчитаем весь заказ, анализ ИИ — заново"
            />
            <Half
              side="right"
              active={half === 'right'}
              icon={<FolderPlus />}
              title="Новый заказ"
              sub="Текущий можно будет вернуть в течение 15 секунд"
            />
          </div>
        </>
      ) : (
        <div className="relative isolate grid flex-1 place-items-center overflow-hidden rounded-3xl border-2 border-dashed border-foreground/35 bg-card/70 shadow-2xl">
          <span aria-hidden className="absolute inset-0 -z-10 bg-blueprint" />
          <div className="flex flex-col items-center gap-3 px-6 text-center">
            <Tile active>
              <FileUp />
            </Tile>
            <div className="mt-1 text-xl font-semibold tracking-[-0.015em]">{processing ? 'Отпустите — добавим к заказу' : 'Отпустите — начнём расчёт'}</div>
            <div className="text-sm text-muted-foreground">Чертежи DXF и PDF, текст заявки TXT — файлами или папкой целиком</div>
          </div>
        </div>
      )}
    </div>
  );
}
