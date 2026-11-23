// Замечание уровня заказа (цены, заявка, раскрой) в боковой панели: раздел, заголовок, полный текст, цитаты,
// действия и переход на нужную вкладку. Решено (или исчезло) — «Замечание решено».
// Отступы по краям даёт панель (PositionSheet).
import type { ReactElement } from 'react';
import { ArrowRight, Check } from 'lucide-react';
import { SECTION_TITLE, type SectionId } from '@/attention.ts';
import { Button } from '@/components/ui/button.tsx';
import { setTab } from '@/store/actions.ts';
import { useDerived } from '@/store/derived.tsx';
import { useStore } from '@/store/store.ts';
import type { TabId } from '@/store/types.ts';
import { AttentionItemView } from './AttentionItemView.tsx';

export interface AttentionItemPanelProps {
  itemId: string;
}

const TAB_OF: Partial<Record<SectionId, { tab: TabId; label: string }>> = {
  prices: { tab: 'prices', label: 'Цены mc.ru' },
  nesting: { tab: 'metal', label: 'Металл и раскрой' },
  request: { tab: 'positions', label: 'Позиции' },
};

export function AttentionItemPanel({ itemId }: AttentionItemPanelProps): ReactElement {
  const { attention } = useDerived();
  const triage = useStore((s) => s.ui.triage);
  const item = attention.items.find((i) => i.id === itemId);
  if (!item || item.closed) {
    return (
      <div role="status" className="animate-fade-up flex flex-col items-center gap-1.5 px-4 py-10 text-center">
        <span aria-hidden className="mb-1.5 grid size-10 place-items-center rounded-full bg-ok-soft text-ok ring-1 ring-ok/20 ring-inset">
          <Check className="size-5" />
        </span>
        <div className="text-sm font-semibold">Замечание решено</div>
        <p className="max-w-xs text-sm text-muted-foreground">Можно перейти к следующему или закрыть панель.</p>
      </div>
    );
  }
  const link = TAB_OF[item.section];
  return (
    <div className="space-y-4">
      <div className="label-caps">{SECTION_TITLE[item.section]}</div>
      <AttentionItemView item={item} dense={false} current={!!triage && triage.ids[triage.index] === item.id} />
      {link && (
        <Button variant="outline" size="sm" onClick={() => setTab(link.tab)}>
          Открыть вкладку «{link.label}»
          <ArrowRight aria-hidden />
        </Button>
      )}
    </div>
  );
}
