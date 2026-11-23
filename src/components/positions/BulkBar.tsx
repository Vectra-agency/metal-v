// Панель массовой правки выбранных позиций — плавает снизу по центру: число выбранных (там же «снять выделение»),
// материал, толщина, гибы, кол-во, включить/исключить, принять предложения ИИ, удалить (сразу, с «Вернуть»).
// Группы разделены промежутком, не линиями: уже 1280 px панель переносится в две строки. На телефоне скрыта.
import { useState, type ReactElement, type ReactNode } from 'react';
import { pendingOffers } from '@/ai/apply.ts';
import { Button } from '@/components/ui/button.tsx';
import { MaterialSelect } from '@/components/common/MaterialSelect.tsx';
import { NumInput } from '@/components/common/NumInput.tsx';
import { ThicknessPicker } from '@/components/common/ThicknessPicker.tsx';
import { CircleCheck, CircleMinus, Sparkles, Trash2, X } from '@/components/common/icons.ts';
import { cn } from '@/lib/utils.ts';
import { bulkEdit, clearSelection, removePositions } from '@/store/actions.ts';
import { acceptSuggestions } from '@/store/aiActions.ts';
import { useStore } from '@/store/store.ts';
import { livePositions } from './rowModel.ts';

/** Подпись и поле рядом */
function Field({ label, children }: { label: string; children: ReactNode }): ReactElement {
  return (
    <div className="flex items-center gap-1.5">
      <span className="text-xs text-muted-foreground">{label}</span>
      {children}
    </div>
  );
}

function Bar({ ids }: { ids: string[] }): ReactElement {
  const order = useStore((s) => s.order);
  const live = livePositions(order.positions, order.ai);
  const set = new Set(ids);
  const sel = live.filter((p) => set.has(p.id));
  // список толщин — по материалу первой выбранной позиции
  const materialId = sel[0]?.materialId ?? 'st3';
  const offers = pendingOffers(order.ai, order.positions).filter((o) => set.has(o.positionId));
  // последнее применённое значение остаётся в поле — видно, что сделано
  const [mat, setMat] = useState<string | null>(null);
  const [thickness, setThickness] = useState<number | null>(null);
  const [bends, setBends] = useState(0);
  const [qty, setQty] = useState(0);
  const n = ids.length;
  return (
    <div role="toolbar" aria-label="Действия с выбранными позициями" className="flex flex-wrap items-center justify-center gap-x-4 gap-y-2">
      {/* сколько выбрано — тёмный чип; крестик в нём снимает выделение */}
      <div className="flex h-8 items-center gap-1 rounded-lg bg-primary pr-1 pl-2.5 text-sm font-medium text-primary-foreground shadow-xs">
        <span className="tabular-nums">Выбрано: {n}</span>
        <Button
          size="icon-xs"
          variant="ghost"
          aria-label="Снять выделение"
          title="Снять выделение"
          onClick={clearSelection}
          className="text-primary-foreground/70 hover:bg-primary-foreground/15 hover:text-primary-foreground"
        >
          <X />
        </Button>
      </div>

      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <Field label="Материал">
          <MaterialSelect
            size="sm"
            value={mat}
            placeholder="—"
            onChange={(m) => {
              setMat(m);
              bulkEdit(ids, { materialId: m });
            }}
            aria-label="Материал у выбранных"
            className="w-[116px]"
          />
        </Field>
        <Field label="Толщина">
          <ThicknessPicker
            size="sm"
            materialId={mat ?? materialId}
            value={thickness}
            onChange={(t) => {
              setThickness(t);
              bulkEdit(ids, { thickness: t });
            }}
            aria-label="Толщина у выбранных"
            className="w-[76px]"
          />
        </Field>
        <Field label="Гибов">
          <NumInput
            size="sm"
            allowEmpty
            placeholder="—"
            value={bends}
            aria-label="Гибов на 1 шт у выбранных"
            onChange={(v) => {
              const b = Math.round(v);
              setBends(b);
              bulkEdit(ids, { bends: b });
            }}
            className="w-12"
          />
        </Field>
        <Field label="Кол-во">
          <NumInput
            size="sm"
            allowEmpty
            placeholder="—"
            value={qty}
            aria-label="Количество у выбранных, шт"
            onChange={(v) => {
              if (v < 1) return;
              const q = Math.round(v);
              setQty(q);
              bulkEdit(ids, { qty: q });
            }}
            className="w-14"
          />
        </Field>
      </div>

      <div className="flex flex-wrap items-center gap-1">
        <Button size="sm" variant="ghost" onClick={() => bulkEdit(ids, { disabled: false })}>
          <CircleCheck />
          Включить
        </Button>
        <Button size="sm" variant="ghost" onClick={() => bulkEdit(ids, { disabled: true })}>
          <CircleMinus />
          Исключить
        </Button>
        {offers.length > 0 && (
          <Button
            size="sm"
            variant="outline"
            aria-label={`Принять предложения ИИ (${offers.length})`}
            title="Принять предложения ИИ"
            className="ml-1 border-ai/40 text-ai hover:border-ai/60 hover:bg-ai-soft hover:text-ai dark:border-ai/40"
            onClick={() => acceptSuggestions(offers.map((o) => o.s.id))}
          >
            <Sparkles />
            {/* уже 1536 px — коротко: панель остаётся в одну строку и на 1280 */}
            <span className="max-2xl:hidden">Принять предложения ИИ</span>
            <span className="2xl:hidden">Принять</span>({offers.length})
          </Button>
        )}
        <Button size="sm" variant="destructive" className="ml-1" onClick={() => removePositions(ids)}>
          <Trash2 />
          Удалить
        </Button>
      </div>
    </div>
  );
}

export function BulkBar(): ReactElement | null {
  const selection = useStore((s) => s.ui.selection);
  const positions = useStore((s) => s.order.positions);
  const ids = selection.filter((id) => positions.some((p) => p.id === id));
  if (!ids.length) return null;
  return (
    // обёртка живёт, пока что-то выбрано: появление (fade-up) не повторяется при каждом щелчке по флажку
    <div
      className={cn(
        'fixed inset-x-0 bottom-5 z-40 mx-auto w-fit max-w-[calc(100vw-2rem)] animate-fade-up rounded-2xl bg-popover p-2 text-popover-foreground',
        'shadow-xl ring-1 ring-foreground/10 max-md:hidden print:hidden',
      )}
    >
      {/* новый набор — поля «Гибов» и «Кол-во» снова пустые */}
      <Bar key={ids.join(',')} ids={ids} />
    </div>
  );
}
