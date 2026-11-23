// Список «Требует внимания» по разделам (порядок — SECTION_TITLE): закрытые скрыты, «Изменено ИИ» свёрнуто,
// одинаковые предложения ИИ для нескольких позиций — одной строкой «… — 2 поз.» с «Принять для 2».
// limit — превью: первые N строк сплошным списком без подписей разделов (карточка ИИ: 3, остальные — «Показать ещё»).
// Корень — контейнер (@container): на широком месте действия строки встают справа от текста.
import { useState, type ReactElement, type ReactNode } from 'react';
import type { AttentionItem, OfferGroup } from '@/attention.ts';
import { cn } from '@/lib/utils.ts';
import { Button } from '@/components/ui/button.tsx';
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@/components/ui/collapsible.tsx';
import { ChevronDown, ChevronRight, Sparkles } from '@/components/common/icons.ts';
import { openPosition } from '@/store/actions.ts';
import { acceptSuggestions, rejectSuggestions } from '@/store/aiActions.ts';
import { useDerived } from '@/store/derived.tsx';
import { useStore } from '@/store/store.ts';
import { AI_ACCEPT, QUIET, TOUCH } from './AiMark.tsx';
import { attentionBlocks, type AttentionBlock } from './attentionRows.ts';
import { AttentionItemView } from './AttentionItemView.tsx';

function SectionHead({ children }: { children: ReactNode }): ReactElement {
  return <h4 className="label-caps mb-0.5">{children}</h4>;
}

function OfferGroupRow({ g }: { g: OfferGroup }): ReactElement {
  const [open, setOpen] = useState(false);
  const names = useStore((s) => s.order.positions);
  const n = g.positionIds.length;
  return (
    <Collapsible open={open} onOpenChange={setOpen} className="-mx-2 rounded-lg px-2 py-2 transition-colors hover:bg-surface/80">
      <div className="flex gap-2.5">
        <Sparkles aria-hidden className="mt-0.5 size-3.5 shrink-0 text-ai" />
        <div className="min-w-0 flex-1 @2xl:flex @2xl:items-start @2xl:gap-4">
          <div className="min-w-0 flex-1 text-[13px] leading-snug font-medium">{g.title}</div>
          <div className="mt-1.5 flex flex-wrap items-center gap-1 @2xl:mt-0 @2xl:shrink-0 @2xl:justify-end">
            <Button variant="ghost" size="xs" className={cn(AI_ACCEPT, TOUCH)} onClick={() => acceptSuggestions(g.suggestionIds)}>
              Принять для {n}
            </Button>
            <Button variant="ghost" size="xs" className={cn(QUIET, TOUCH)} onClick={() => rejectSuggestions(g.suggestionIds)}>
              Отклонить
            </Button>
            <CollapsibleTrigger asChild>
              <Button variant="ghost" size="xs" className={cn(QUIET, TOUCH, 'pl-1')} aria-label={open ? 'Скрыть позиции' : 'Показать позиции'}>
                {open ? <ChevronDown aria-hidden /> : <ChevronRight aria-hidden />}
                Позиции
              </Button>
            </CollapsibleTrigger>
          </div>
        </div>
      </div>
      <CollapsibleContent>
        <ul className="mt-2 ml-6 flex flex-wrap gap-1.5 text-xs">
          {g.positionIds.map((id) => (
            <li key={id}>
              <button
                type="button"
                className="focus-ring rounded-md bg-surface px-1.5 py-0.5 text-left ring-1 ring-foreground/6 ring-inset hover:bg-muted hover:underline"
                onClick={() => openPosition(id, { reveal: true, focus: 'ai' })}
              >
                {names.find((p) => p.id === id)?.name ?? id}
              </button>
            </li>
          ))}
        </ul>
      </CollapsibleContent>
    </Collapsible>
  );
}

function Items({ items, current }: { items: AttentionItem[]; current: string | null }): ReactElement {
  return (
    <>
      {items.map((it) => (
        <AttentionItemView key={it.id} item={it} current={it.id === current} />
      ))}
    </>
  );
}

/** «Изменено ИИ» — свёрнутый раздел: заголовок-переключатель */
function FoldedBlock({ b, current }: { b: AttentionBlock; current: string | null }): ReactElement {
  const [open, setOpen] = useState(false);
  return (
    <Collapsible open={open} onOpenChange={setOpen} asChild>
      <section aria-label={b.title} className="not-first:mt-3">
        <CollapsibleTrigger asChild>
          <button type="button" className="focus-ring group/fold -ml-1 inline-flex items-center gap-1 rounded-md py-0.5 pr-1.5 pl-1 hover:bg-surface">
            {open ? <ChevronDown aria-hidden className="size-3.5 text-muted-foreground" /> : <ChevronRight aria-hidden className="size-3.5 text-muted-foreground" />}
            <span className="label-caps group-hover/fold:text-foreground">{b.title}</span>
            <span className="text-xs text-muted-foreground tabular-nums">{b.items.length}</span>
          </button>
        </CollapsibleTrigger>
        <CollapsibleContent>
          <Items items={b.items} current={current} />
        </CollapsibleContent>
      </section>
    </Collapsible>
  );
}

export function AttentionList({ limit }: { limit?: number }): ReactElement | null {
  const { attention } = useDerived();
  const triage = useStore((s) => s.ui.triage);
  const current = triage ? (triage.ids[triage.index] ?? null) : null;
  const blocks = attentionBlocks(attention);
  if (!blocks.length) return null;
  let left = limit ?? Number.POSITIVE_INFINITY;
  const out: ReactElement[] = [];
  for (const b of blocks) {
    if (left <= 0) break;
    if (b.folded) {
      out.push(<FoldedBlock key={b.id} b={b} current={current} />);
      left -= 1;
      continue;
    }
    const groups = b.groups.slice(0, left);
    left -= groups.length;
    const items = b.items.slice(0, Math.max(0, left));
    left -= items.length;
    const rows = (
      <>
        {groups.map((g) => (
          <OfferGroupRow key={g.key} g={g} />
        ))}
        <Items items={items} current={current} />
      </>
    );
    // превью (limit) — сплошной список самых важных строк без подписей разделов; полный список — по разделам
    out.push(
      limit != null ? (
        <div key={b.id}>{rows}</div>
      ) : (
        <section key={b.id} aria-label={b.title} className="not-first:mt-3">
          <SectionHead>{b.title}</SectionHead>
          {rows}
        </section>
      ),
    );
  }
  return <div className="@container text-sm">{out}</div>;
}
