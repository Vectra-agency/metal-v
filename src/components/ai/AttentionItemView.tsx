// Одно замечание: значок важности, заголовок-ссылка (к позиции или к месту в заказе) — обозначение позиции
// полужирным, суть обычным; пояснение с отметками цитат; действия: «Принять …» — мягкая фиолетовая кнопка,
// «Отклонить», «Открыть» и «Верно» — тихие, прочие (габарит, чертёж, цены…) — первая обведённая.
// dense — строка в списке (пояснение в 2 строки; в широком контейнере @container действия справа),
// иначе — полностью (в боковой панели).
import type { ReactElement, ReactNode } from 'react';
import { Check, ChevronRight } from 'lucide-react';
import { focusOf, type AttentionAction, type AttentionItem } from '@/attention.ts';
import { checkQuote, normalize, quoteSpans, type EvidenceSources } from '@/evidence.ts';
import { hhmm } from '@/format.ts';
import { cn } from '@/lib/utils.ts';
import type { OrderPosition } from '@/order.ts';
import { Button } from '@/components/ui/button.tsx';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip.tsx';
import { StatusIcon } from '@/components/common/StatusIcon.tsx';
import { X } from '@/components/common/icons.ts';
import { openPosition } from '@/store/actions.ts';
import { runAttentionAction } from '@/store/aiActions.ts';
import { useStore } from '@/store/store.ts';
import { AI_ACCEPT, QUIET, TOUCH } from './AiMark.tsx';
import { AiText, EvidenceMark, useEvidenceSources } from './AiText.tsx';

export interface AttentionItemViewProps {
  item: AttentionItem;
  dense?: boolean;
  current?: boolean; // текущее в разборе по очереди
}

const AI_KINDS = new Set<AttentionItem['kind']>(['aiProblem', 'aiCheck', 'aiOffer', 'aiAuto']);

function labelOf(item: AttentionItem, a: AttentionAction): string {
  switch (a.kind) {
    case 'open':
      return a.label ?? 'Открыть';
    case 'ack':
      return item.ackLabel ?? 'Верно';
    case 'accept':
    case 'revert':
    case 'group':
    case 'filter':
      return a.label;
    case 'reject':
      return 'Отклонить';
    case 'setDims':
      return 'Задать габарит';
    case 'drawing':
      return 'Чертёж';
    case 'addPart':
      return '+ Добавить деталь';
    case 'refreshPrices':
      return 'Обновить цены';
    case 'runAi':
      return 'Запустить анализ ИИ';
    case 'acceptDxf':
      return 'Считать как есть';
  }
}

/** Куда ведёт заголовок: позиция — её карточка; замечание заказа — его первое действие (кроме «Верно») */
function navigate(item: AttentionItem): (() => void) | null {
  if (item.positionId) {
    const id = item.positionId;
    return () => openPosition(id, { reveal: true, focus: focusOf(item) });
  }
  const first = item.actions.find((a) => a.kind !== 'ack');
  return first ? () => runAttentionAction(item, first) : null;
}

/** Название позиции так же, как в заголовках замечаний (attention.ts): имя, файл или «Позиция N» */
function positionName(positions: OrderPosition[], id: string | undefined): string | null {
  if (!id) return null;
  const i = positions.findIndex((p) => p.id === id);
  if (i < 0) return null;
  const p = positions[i];
  return p.name || p.fileName || `Позиция ${i + 1}`;
}

const capFirst = (s: string) => s.replace(/^[а-яё]/, (ch) => ch.toUpperCase());

/** Текст с отметкой ✓/? сразу после каждой цитаты «…» (без подсказки — заголовок сам кнопка) */
function withMarks(text: string, src: EvidenceSources, positionId: string | undefined): ReactNode[] {
  const out: ReactNode[] = [];
  let at = 0;
  for (const q of quoteSpans(text)) {
    if (normalize(q.inner).length < 4) continue;
    out.push(text.slice(at, q.end), <EvidenceMark key={q.end} e={checkQuote(q.inner, src, positionId)} plain />);
    at = q.end;
  }
  out.push(text.slice(at));
  return out;
}

export function AttentionItemView({ item, dense = true, current }: AttentionItemViewProps): ReactElement {
  const configured = useStore((s) => !!s.ai.server?.configured);
  const blockedUntil = useStore((s) => s.prices.blockedUntil);
  const pricesBusy = useStore((s) => !!s.prices.busy);
  const name = useStore((s) => positionName(s.order.positions, item.positionId));
  const src = useEvidenceSources();
  const ai = AI_KINDS.has(item.kind);
  // «НГЭН.745421.0001 — Количество в заявке больше…»: обозначение отдельно, чтобы выделить его начертанием.
  // Полный вид замечания позиции бывает только в её же карточке — там обозначение уже в заголовке панели
  const named = !!name && item.title.startsWith(`${name} — `);
  const lead = named && dense ? name : null;
  const rest = named ? item.title.slice(name.length + 3) : item.title;
  const text = named && !dense ? capFirst(rest) : rest;
  const message = ai ? withMarks(text, src, item.positionId) : [text];
  const title = (
    <>
      {lead && (
        <>
          <span className="font-medium text-foreground underline-offset-2 group-hover/title:underline">{lead}</span>
          <span className="text-muted-foreground"> — </span>
        </>
      )}
      <span className={lead ? 'text-foreground/90' : 'font-medium text-foreground underline-offset-2 group-hover/title:underline'}>{message}</span>
    </>
  );
  const go = navigate(item);
  // замечание ИИ с ждущим предложением решают «Принять»/«Отклонить»: «Верно» закрыло бы его, а предложение
  // (например, «Исключить») осталось бы висеть, и позиция молча осталась бы в расчёте
  const deciding = (item.kind === 'aiProblem' || item.kind === 'aiCheck') && item.actions.some((a) => a.kind === 'reject');
  const actions = item.closed ? [] : item.actions.filter((a) => (a.kind !== 'runAi' || configured) && !(deciding && a.kind === 'ack'));
  const offers = actions.filter((a) => a.kind === 'accept').length;
  const blocked = blockedUntil != null && blockedUntil > Date.now();

  const button = (a: AttentionAction, i: number): ReactElement => {
    const label = labelOf(item, a);
    const run = () => runAttentionAction(item, a);
    // несколько предложений в одном замечании: «Принять …» + ✕ рядом с ним
    if (a.kind === 'reject' && offers > 1) {
      const pair = actions[i - 1];
      const what = pair?.kind === 'accept' ? pair.label.replace(/^Принять\s*/, '') : '';
      return (
        <Button
          key={i}
          variant="ghost"
          size="icon-xs"
          aria-label={`Отклонить ${what}`.trim()}
          title="Отклонить"
          onClick={run}
          className={cn(QUIET, TOUCH, '-ml-0.5 mr-1 max-md:w-7')}
        >
          <X aria-hidden />
        </Button>
      );
    }
    if (a.kind === 'accept') {
      return (
        <Button key={i} variant="ghost" size="xs" className={cn(AI_ACCEPT, TOUCH)} onClick={run}>
          {label}
        </Button>
      );
    }
    if (a.kind === 'reject' || a.kind === 'open' || a.kind === 'ack') {
      return (
        <Button
          key={i}
          variant="ghost"
          size="xs"
          className={cn(QUIET, TOUCH, a.kind === 'open' && 'gap-0.5 pr-1.5')}
          title={a.kind === 'ack' && !item.ackLabel ? 'Проверено — скрыть замечание' : undefined}
          onClick={run}
        >
          {a.kind === 'ack' && <Check aria-hidden />}
          {label}
          {a.kind === 'open' && <ChevronRight aria-hidden className="opacity-60" />}
        </Button>
      );
    }
    const disabled = a.kind === 'refreshPrices' && (blocked || pricesBusy);
    const el = (
      <Button key={i} variant={i === 0 ? 'outline' : 'ghost'} size="xs" disabled={disabled} className={TOUCH} onClick={run}>
        {label}
      </Button>
    );
    if (a.kind === 'refreshPrices' && blocked) {
      return (
        <Tooltip key={i}>
          <TooltipTrigger asChild>
            <span tabIndex={0} className="focus-ring rounded-md">
              {el}
            </span>
          </TooltipTrigger>
          <TooltipContent>Можно повторить в {hhmm(blockedUntil)}</TooltipContent>
        </Tooltip>
      );
    }
    return el;
  };

  return (
    <div
      data-attention-id={item.id}
      className={cn(
        'flex gap-2.5 rounded-lg',
        dense ? '-mx-2 px-2 py-2 transition-colors hover:bg-surface/80' : 'py-1',
        current && (dense ? 'bg-ai-soft/50 ring-1 ring-ai/25 ring-inset hover:bg-ai-soft/60' : '-mx-3 bg-ai-soft/40 px-3 py-2.5 ring-1 ring-ai/25 ring-inset'),
        item.closed && 'opacity-70',
      )}
    >
      <StatusIcon kind={item.closed ? 'ok' : item.severity} className={cn('shrink-0 self-start', dense ? 'mt-px text-sm' : 'mt-0.5 text-[15px]')} />
      <div className={cn('min-w-0 flex-1', dense && '@2xl:flex @2xl:items-start @2xl:gap-4')}>
        <div className="min-w-0 flex-1">
          <div className={cn('leading-snug', dense ? 'text-[13px]' : 'text-sm')}>
            {go ? (
              <button type="button" onClick={go} className="group/title focus-ring rounded-sm text-left">
                {title}
              </button>
            ) : (
              <span>{title}</span>
            )}
            {item.closed && <span className="ml-1.5 text-xs text-ok">решено</span>}
          </div>
          {item.text && (
            <AiText
              as="p"
              text={item.text}
              positionId={item.positionId}
              evidence={ai}
              className={cn('mt-0.5 text-muted-foreground', dense ? 'line-clamp-2 text-xs leading-normal' : 'text-[13px] leading-relaxed')}
            />
          )}
        </div>
        {actions.length > 0 && (
          <div className={cn('mt-1.5 flex flex-wrap items-center gap-1', dense && '@2xl:mt-0 @2xl:max-w-[50%] @2xl:shrink-0 @2xl:justify-end')}>
            {actions.map((a, i) => button(a, i))}
          </div>
        )}
      </div>
    </div>
  );
}
