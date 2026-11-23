// «Перед отправкой»: что ещё не проверено (ошибки, пункты для проверки, цены металла, вопросы клиенту)
// и внутренняя строка «Только для вас» — в КП она не попадает. Строка-ссылка нажимается целиком (значок, текст, →);
// действие без перехода («Проверить по очереди», «Включить») — кнопкой под текстом.
import type { ReactElement, ReactNode } from 'react';
import { Button } from '@/components/ui/button.tsx';
import { Spinner } from '@/components/ui/spinner.tsx';
import { ChevronRight, CircleCheck, Info, Lock, OctagonAlert, TriangleAlert } from '@/components/common/icons.ts';
import { cn } from '@/lib/utils.ts';
import { dateDay, pct1, plural, rub0 } from '@/format.ts';
import { pendingOffers } from '@/ai/apply.ts';
import type { AttentionItem } from '@/attention.ts';
import type { AiSuggestionKind } from '@/core/ai.ts';
import { materialText } from '@/quote.ts';
import { pairFetchedAt } from '@/prices.ts';
import { openPosition, openSheet, setQuoteQuestions, setTab } from '@/store/actions.ts';
import { acknowledge, startTriage } from '@/store/aiActions.ts';
import { useDerived } from '@/store/derived.tsx';
import { runAnalysis } from '@/store/pipelineActions.ts';
import { useStore } from '@/store/store.ts';

/** «Заявка и документы» на поле заявки клиента */
const toRequest = () => openSheet({ kind: 'request', section: 'request' });

/** Открыть замечание: позицию (с нужным полем) или замечание по заказу */
function openItem(item: AttentionItem): void {
  const open = item.actions.find((a) => a.kind === 'open');
  if (open?.kind === 'open') openPosition(open.positionId, { focus: open.focus });
  else if (item.positionId) openPosition(item.positionId);
  else openSheet({ kind: 'item', itemId: item.id });
}

const OK = <CircleCheck className="text-ok" />;
const WARN = <TriangleAlert className="text-warn" />;

interface RowProps {
  icon: ReactNode;
  children: ReactNode;
  onClick?: () => void; // строка-ссылка: нажимается целиком
  action?: ReactNode; // кнопка под текстом
  tone?: 'ok' | 'ai'; // «всё проверено» — зелёная плашка, «идёт анализ ИИ» — фиолетовая
}

function Row({ icon, children, onClick, action, tone }: RowProps): ReactElement {
  const line = 'flex w-full items-start gap-2.5 rounded-lg px-2 py-1.5 text-left';
  const body = (
    <>
      <span className="mt-px shrink-0 [&_svg]:size-4">{icon}</span>
      <span className="min-w-0 flex-1">{children}</span>
      {onClick && (
        <ChevronRight aria-hidden className="mt-px size-4 shrink-0 text-muted-foreground/70 transition-transform duration-150 ease-out-soft group-hover:translate-x-0.5" />
      )}
    </>
  );
  return (
    <li className={cn('flex flex-col rounded-lg', tone === 'ok' && 'bg-ok-soft font-medium text-ok', tone === 'ai' && 'bg-ai-soft')}>
      {onClick ? (
        <button type="button" onClick={onClick} className={cn(line, 'group transition-colors hover:bg-foreground/[0.045] focus-ring')}>
          {body}
        </button>
      ) : (
        <div className={line}>{body}</div>
      )}
      {action && <div className="flex flex-wrap gap-1.5 pb-1.5 pl-[2.125rem]">{action}</div>}
    </li>
  );
}

/** Кнопка действия под текстом строки */
function Act({ children, onClick, title }: { children: string; onClick: () => void; title?: string }): ReactElement {
  return (
    <Button variant="outline" size="xs" title={title} onClick={onClick} className="pointer-coarse:h-8 pointer-coarse:px-3">
      {children}
    </Button>
  );
}

export function BeforeSend(): ReactElement {
  const d = useDerived();
  const ai = useStore((s) => s.order.ai);
  const positions = useStore((s) => s.order.positions);
  const acks = useStore((s) => s.order.checks);
  const hasRequest = useStore((s) => !!s.order.request?.trim());
  const hasDocs = useStore((s) => !!s.order.documents?.length || !!s.order.requestLines?.length);
  const ctx = useStore((s) => s.ai.lastContext);
  const canRun = useStore((s) => !!s.ai.server?.configured && !s.ai.run);
  const aiRunning = useStore((s) => !!s.ai.run);
  const book = useStore((s) => s.prices.book);
  const withQuestions = useStore((s) => s.ui.quoteQuestions);
  const q = d.quote;
  const open = d.attention.open;
  const problems = open.filter((i) => i.severity === 'problem');
  const checks = open.filter((i) => i.severity === 'check');
  const prices = checks.filter((i) => i.section === 'prices');

  // замечания о количестве: заявка, «не найдено в файле» для кол-ва, предложения ИИ по количеству
  const kindOf = new Map<string, AiSuggestionKind>();
  for (const r of ai?.analysis.positions ?? []) for (const s of r.suggestions) kindOf.set(s.id, s.kind);
  const isQty = (i: AttentionItem) =>
    i.section === 'request' ||
    (i.kind === 'guessed' && i.id.includes(':qty:')) ||
    i.actions.some((a) => (a.kind === 'accept' || a.kind === 'reject') && a.suggestionIds.some((id) => kindOf.get(id) === 'qty'));
  const qtyOpen = open.some(isQty);
  const qtyAcked = !ai && d.attention.items.some((i) => i.kind === 'qtyUnverified' && i.closed);
  const pending = pendingOffers(ai, positions).length;
  const questions = (ai?.analysis.questions ?? []).filter((x) => x.trim()).length;

  // С чем ИИ мог сверить количество: заявка клиента или документы заказа (.txt, листы PDF без чертежа, строки заявок).
  // Анализ устарел — заявку могли вставить уже после него: смотрим, что видел ИИ (контекст анализа — только в памяти,
  // после перезагрузки считаем, что видел текущие)
  const seen = ai && d.outdated && ctx;
  const seenRequest = seen ? !!ctx.order.request.trim() : hasRequest;
  const seenDocs = seen ? ctx.documents.length > 0 || ctx.unmatchedRequestLines.length > 0 : hasDocs;
  // «Количество верное» без заявки — до новых позиций
  const noSourceId = `qty-nosource:${positions.filter((p) => !p.disabled).length}`;
  let qtyOk = false;
  let qty: ReactElement;
  if (qtyOpen || (!ai && !qtyAcked)) {
    qty = (
      <Row icon={WARN} onClick={toRequest}>
        Количество не сверено с заявкой
      </Row>
    );
  } else if (!ai) {
    qtyOk = true;
    qty = <Row icon={OK}>Количество сверено с заявкой (вручную)</Row>;
  } else if (hasRequest ? seenRequest : hasDocs && seenDocs) {
    qtyOk = true;
    qty = <Row icon={OK}>{hasRequest ? 'Количество сверено с заявкой (ИИ)' : 'Количество сверено с документами заказа (ИИ)'}</Row>;
  } else if (hasRequest || hasDocs) {
    // заявку (документы) добавили после анализа — ИИ количество с ними не сверял
    qty = (
      <Row icon={WARN} action={canRun && <Act onClick={() => void runAnalysis()}>Обновить анализ ИИ</Act>}>
        {hasRequest ? 'Заявка добавлена после анализа ИИ — количество с ней не сверено' : 'Документы добавлены после анализа ИИ — количество с ними не сверено'}
      </Row>
    );
  } else if (acks?.[noSourceId]) {
    qtyOk = true;
    qty = <Row icon={OK}>Количество проверено вручную — заявки нет</Row>;
  } else {
    qty = (
      <Row
        icon={WARN}
        onClick={toRequest}
        action={
          <Act title="Количество проверено — заявки нет" onClick={() => acknowledge(noSourceId)}>
            Количество верное
          </Act>
        }
      >
        Заявки нет — количество взято из файлов · Добавить заявку
      </Row>
    );
  }

  const priceText = (i: AttentionItem): string => {
    const g = i.groupKey ? d.res.groups.find((x) => x.key === i.groupKey) : undefined;
    if (!g) return i.title;
    const label = materialText(g.material.id, g.t);
    if (i.kind === 'priceEstimate') return `${label}: цена — оценка (нет на mc.ru)`;
    const at = pairFetchedAt(book, g.material.id, g.t);
    return at ? `${label}: цена от ${dateDay(at)}` : i.title;
  };

  const allOk = open.length === 0 && qtyOk && pending === 0 && !aiRunning;

  return (
    <section aria-labelledby="before-send-title" className="flex flex-col gap-2">
      <h3 id="before-send-title" className="text-sm font-semibold tracking-tight">
        Перед отправкой
      </h3>
      <ul className="-mx-2 flex flex-col gap-0.5 text-[13px] leading-snug">
        {aiRunning && (
          <Row icon={<Spinner aria-hidden role="presentation" className="text-ai" />} tone="ai">
            Идёт анализ ИИ — сумма предварительная. Если отправить сейчас, его правки не применятся сами
          </Row>
        )}
        {qty}

        {problems.map((i) => (
          <Row key={i.id} icon={<OctagonAlert className="text-danger" />} onClick={() => openItem(i)}>
            <span className="sr-only">ошибка: </span>
            {i.title}
          </Row>
        ))}

        {checks.length > 0 && (
          <Row icon={WARN} action={<Act onClick={() => startTriage()}>Проверить по очереди</Act>}>
            Ещё {checks.length} {plural(checks.length, 'пункт', 'пункта', 'пунктов')} проверить
          </Row>
        )}

        {prices.map((i) => (
          <Row key={i.id} icon={WARN} onClick={() => setTab('prices')}>
            {priceText(i)}
          </Row>
        ))}

        {questions > 0 && !withQuestions && (
          <Row icon={<Info className="text-muted-foreground" />} action={<Act onClick={() => setQuoteQuestions(true)}>Включить</Act>}>
            {questions} {plural(questions, 'вопрос', 'вопроса', 'вопросов')} клиенту {plural(questions, 'не включён', 'не включены', 'не включены')}
          </Row>
        )}

        {allOk && (
          <Row icon={OK} tone="ok">
            Всё проверено — можно отправлять клиенту
          </Row>
        )}
      </ul>
      <div className="mt-1 rounded-lg bg-surface px-3 py-2.5">
        <p className="label-caps flex items-center gap-1.5">
          <Lock aria-hidden className="size-3" />
          Только для вас
        </p>
        <dl className="mt-1.5 grid grid-cols-3 gap-2 text-xs">
          <div className="min-w-0">
            <dt className="text-muted-foreground">Себестоимость</dt>
            <dd className="font-medium whitespace-nowrap tabular-nums">{rub0(q.cost)}</dd>
          </div>
          <div className="min-w-0">
            <dt className="text-muted-foreground">Выручка</dt>
            <dd className="font-medium whitespace-nowrap tabular-nums">{rub0(q.revenue)}</dd>
          </div>
          <div className="min-w-0">
            <dt className="text-muted-foreground">Маржа</dt>
            <dd className="font-medium whitespace-nowrap tabular-nums">{pct1(q.marginPct)}</dd>
          </div>
        </dl>
      </div>
    </section>
  );
}
