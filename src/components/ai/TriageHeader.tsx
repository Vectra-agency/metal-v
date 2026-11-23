// «Замечание k из N» с переходами назад/далее и «Закончить» — над карточкой во время разбора по очереди;
// по нижнему краю — полоса «решено». Клавиши (↓/J, ↑/K, Esc) подключает карточка позиции (P4).
// Разбор закончился сам (всё решено, endTriage('done')) — на месте шапки «Все замечания разобраны», пока панель
// показывает то же, на чём разбор закончился.
import { useState, type ReactElement } from 'react';
import { Check, ListChecks } from 'lucide-react';
import { pendingOffers } from '@/ai/apply.ts';
import { NBSP, plural } from '@/format.ts';
import { Button } from '@/components/ui/button.tsx';
import { Kbd } from '@/components/ui/kbd.tsx';
import { ChevronDown, ChevronUp } from '@/components/common/icons.ts';
import { closeSheet } from '@/store/actions.ts';
import { endTriage, triageNext, triagePrev } from '@/store/aiActions.ts';
import { useDerived } from '@/store/derived.tsx';
import { useStore } from '@/store/store.ts';
import type { SheetState } from '@/store/types.ts';
import { AiTile } from './AiMark.tsx';

/** «Все замечания разобраны»: что дальше — отправлять клиенту или решить предложения ИИ */
function Finished(): ReactElement {
  const pending = useStore((s) => pendingOffers(s.order.ai, s.order.positions).length);
  return (
    <div role="status" className="animate-fade-up flex flex-wrap items-center gap-x-3 gap-y-2 border-b bg-ok-soft/60 px-4 py-2.5 sm:px-5">
      <span aria-hidden className="grid size-7 shrink-0 place-items-center rounded-full bg-ok text-ok-foreground shadow-xs">
        <Check className="size-4" />
      </span>
      <div className="min-w-0 flex-1 leading-tight">
        <div className="text-sm font-semibold">Все замечания разобраны</div>
        <div className="text-xs text-muted-foreground tabular-nums">
          {pending
            ? `${pending}${NBSP}${plural(pending, 'предложение', 'предложения', 'предложений')} ИИ ${plural(pending, 'ждёт', 'ждут', 'ждут')} решения`
            : 'Можно отправлять клиенту'}
        </div>
      </div>
      <Button variant="outline" size="sm" className="max-md:h-9" onClick={closeSheet}>
        Закрыть
      </Button>
    </div>
  );
}

export function TriageHeader(): ReactElement | null {
  const triage = useStore((s) => s.ui.triage);
  const sheet = useStore((s) => s.ui.sheet);
  const { attention } = useDerived();
  // разбор шёл в этой панели и закончился, а панель осталась открытой — так бывает только у endTriage('done')
  // (остальные пути закрывают или меняют панель). Запоминаем, на чём закончился: панель сменилась — шапка уходит
  const [was, setWas] = useState(!!triage);
  const [doneAt, setDoneAt] = useState<SheetState | null>(null);
  if (triage && !was) setWas(true);
  if (!triage && was) {
    setWas(false);
    setDoneAt(sheet);
  }
  if (triage && doneAt) setDoneAt(null);
  if (!triage) return doneAt && doneAt === sheet && attention.done ? <Finished /> : null;

  const open = new Set(attention.open.map((x) => x.id));
  const hasPrev = triage.ids.slice(0, triage.index).some((id) => open.has(id));
  // «Далее» ведёт к любому другому открытому: дальше по списку, пропущенным раньше или появившимся во время разбора
  const current = triage.ids[triage.index];
  const hasNext = attention.open.some((x) => x.id !== current);
  const resolved = triage.ids.filter((id) => !open.has(id)).length;
  const total = triage.ids.length;
  return (
    <div role="group" aria-label="Разбор замечаний по очереди" className="relative bg-ai-soft/45 px-4 py-2.5 sm:px-5">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <div className="flex min-w-0 items-center gap-2.5">
          <AiTile icon={ListChecks} className="bg-card shadow-xs" />
          <div className="leading-tight">
            <div className="text-sm font-semibold tabular-nums">
              Замечание {triage.index + 1} из {total}
            </div>
            <div className="text-xs text-muted-foreground tabular-nums">
              решено {resolved} из {total}
            </div>
          </div>
        </div>
        <div className="ml-auto flex items-center gap-1">
          <Button variant="ghost" size="sm" className="max-md:h-9" onClick={triagePrev} disabled={!hasPrev} aria-label="Предыдущее замечание (K)">
            <ChevronUp aria-hidden />
            Назад
            <Kbd className="ml-0.5 max-md:hidden">K</Kbd>
          </Button>
          <Button variant="outline" size="sm" className="max-md:h-9 max-md:px-3.5" onClick={triageNext} disabled={!hasNext} aria-label="Следующее замечание (J)">
            Далее
            <ChevronDown aria-hidden />
            <Kbd className="ml-0.5 max-md:hidden">J</Kbd>
          </Button>
          <Button
            variant="ghost"
            size="sm"
            className="text-muted-foreground hover:text-foreground max-md:h-9"
            onClick={() => {
              endTriage('user');
              closeSheet();
            }}
          >
            Закончить
          </Button>
        </div>
      </div>
      {/* полоса «решено» по нижнему краю шапки */}
      <div aria-hidden className="absolute inset-x-0 bottom-0 h-0.5 bg-ai/12">
        <div className="h-full bg-ai transition-[width] duration-300 ease-out-soft" style={{ width: `${total ? (resolved / total) * 100 : 0}%` }} />
      </div>
    </div>
  );
}
