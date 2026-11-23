// Количество не найдено ни в файлах, ни в заявке — расчёт сделан по 1 шт, и итог неверен в разы.
// Плашка над итогом: сколько позиций без количества, поля, чтобы вписать его сразу, и «Вставить заявку».
import type { ReactElement } from 'react';
import { ClipboardPaste } from 'lucide-react';
import { Button } from '@/components/ui/button.tsx';
import { NumInput } from '@/components/common/NumInput.tsx';
import { TriangleAlert } from '@/components/common/icons.ts';
import { plural } from '@/format.ts';
import { editPosition, openSheet } from '@/store/actions.ts';
import { useDerived } from '@/store/derived.tsx';

const SHOWN = 8;

export function QtyMissingBanner(): ReactElement | null {
  // позиции с правками ИИ: количество, проставленное ИИ по заявке, уже не «не найдено»
  const positions = useDerived().positions;
  const missing = positions.filter((p) => !p.disabled && p.guessed.qty);
  if (!missing.length) return null;
  const n = missing.length;
  const all = n === positions.filter((p) => !p.disabled).length;
  return (
    <section
      aria-label="Количество не указано"
      className="no-print flex animate-fade-up flex-col gap-3 rounded-xl bg-warn-soft p-4 text-sm text-foreground ring-1 ring-warn/25 max-sm:p-3"
    >
      <div className="flex flex-wrap items-start gap-x-3 gap-y-3">
        <span aria-hidden className="grid size-8 shrink-0 place-items-center rounded-full bg-warn/12 text-warn ring-1 ring-warn/15">
          <TriangleAlert className="size-4" />
        </span>
        <div className="min-w-0 flex-1 basis-64">
          <h2 className="font-semibold tracking-tight">
            {all ? 'Количество не указано' : `Количество не найдено у ${n} ${plural(n, 'позиции', 'позиций', 'позиций')}`} — посчитано по 1 шт
          </h2>
          <p className="mt-0.5 text-[13px] text-pretty text-muted-foreground">
            В именах файлов и в заявке его нет, поэтому себестоимость и цена клиенту сейчас занижены. Вставьте заявку клиента или впишите количество
            ниже.
          </p>
        </div>
        <Button size="sm" onClick={() => openSheet({ kind: 'request', section: 'request' })} className="max-sm:ml-11">
          <ClipboardPaste data-icon="inline-start" />
          Вставить заявку
        </Button>
      </div>
      <div className="grid gap-2 sm:grid-cols-2 sm:pl-11 xl:grid-cols-3">
        {missing.slice(0, SHOWN).map((p) => (
          <label key={p.id} className="flex min-w-0 items-center gap-2 rounded-lg bg-card/80 py-1 pr-1 pl-2.5 ring-1 ring-foreground/6 dark:bg-card/50">
            <span className="min-w-0 flex-1 truncate font-medium" title={p.name}>
              {p.name}
            </span>
            <NumInput
              size="sm"
              value={p.qty}
              min={1}
              guessed
              onChange={(qty) => editPosition(p.id, { qty: Math.max(1, Math.round(qty)) })}
              aria-label={`Количество, шт: ${p.name}`}
              suffix="шт"
              className="w-24"
            />
          </label>
        ))}
      </div>
      {n > SHOWN && <p className="text-[13px] text-muted-foreground sm:pl-11">…и ещё {n - SHOWN} — в таблице позиций, поля подсвечены</p>}
    </section>
  );
}
