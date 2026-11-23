// Карточка «Анализ ИИ» (id="ai-card" — контракт, к ней прокручивает P1). Шапка — статус и уверенность; итог ИИ
// и как он изменил цену; «Требует внимания»: первые 3 замечания (остальные — «Показать ещё») с «Разобрать по
// очереди» и «Принять все предложения»; сбоку — вопросы клиенту, риски, рекомендации; в подвале — «Что видел ИИ»
// и данные запуска (модель, время, стоимость). Свёрнута — одна строка со счётчиками.
// Авто (ui.aiCardOpen = null): раскрыта, если есть открытые проблемы, идёт анализ или ждёт поздний результат.
// Телефон: строка-кнопка, полная карточка — в нижней панели (кнопки разбора — внизу панели, под пальцем).
import { useEffect, useLayoutEffect, useRef, useState, type ReactElement, type ReactNode } from 'react';
import { toast } from 'sonner';
import { CloudOff, ListChecks, Undo2, Unplug } from 'lucide-react';
import { appliedCount, pendingOffers } from '@/ai/apply.ts';
import type { AiAnalysis } from '@/core/ai.ts';
import { dateDay, dateShort, elapsed, hhmm, n0, n2, NBSP, plural, signedRub } from '@/format.ts';
import { cn } from '@/lib/utils.ts';
import { useMediaQuery } from '@/hooks/useMediaQuery.ts';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert.tsx';
import { Button } from '@/components/ui/button.tsx';
import { Card } from '@/components/ui/card.tsx';
import { Checkbox } from '@/components/ui/checkbox.tsx';
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@/components/ui/collapsible.tsx';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu.tsx';
import { ScrollArea } from '@/components/ui/scroll-area.tsx';
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from '@/components/ui/sheet.tsx';
import { Spinner } from '@/components/ui/spinner.tsx';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip.tsx';
import {
  ChevronDown,
  ChevronRight,
  ChevronUp,
  CircleCheck,
  CircleHelp,
  Copy,
  Ellipsis,
  History,
  OctagonAlert,
  RefreshCw,
  Sparkles,
  TriangleAlert,
} from '@/components/common/icons.ts';
import { openSheet, setAiCardOpen, setFilter, setQuoteQuestions, setTab } from '@/store/actions.ts';
import { acceptAllPending, revertAllAi, startTriage } from '@/store/aiActions.ts';
import { useDerived } from '@/store/derived.tsx';
import { cancelAnalysis, runAnalysis } from '@/store/pipelineActions.ts';
import { useStore } from '@/store/store.ts';
import type { AiRun } from '@/store/types.ts';
import { AiContextView } from './AiContextView.tsx';
import { AiTile, Pill } from './AiMark.tsx';
import { AiText } from './AiText.tsx';
import { attentionBlocks, totalRows } from './attentionRows.ts';
import { AttentionList } from './AttentionList.tsx';
import { PendingAiBanner } from './PendingAiBanner.tsx';
import { useAcceptAllDelta } from './useSuggestionDelta.ts';

// ---------- подписи ----------

const CONFIDENCE: Record<AiAnalysis['confidence'], { word: string; icon: ReactNode }> = {
  high: { word: 'высокая', icon: <CircleCheck aria-hidden className="text-ok" /> },
  medium: { word: 'средняя', icon: <TriangleAlert aria-hidden className="text-warn" /> },
  low: { word: 'низкая', icon: <OctagonAlert aria-hidden className="text-danger" /> },
};

/** Сколько замечаний видно в свёрнутом списке карточки (остальные — «Показать ещё») */
const TOP = 3;

/** «anthropic/claude-haiku-5.5» → «claude-haiku-5.5» */
const shortModel = (m: string) => m.replace(/^.*\//, '');
/** Та же модель: без поставщика и даты версии («gpt-4o-mini-2024-07-18» = «openai/gpt-4o-mini»), как bareModel на сервере */
const sameModel = (a: string, b: string) => {
  const k = (m: string) =>
    shortModel(m.trim().toLowerCase()).replace(/[-@](?:\d{4}-\d{2}-\d{2}|\d{8}|latest)$/, '');
  return k(a) === k(b);
};

/** Текст сервера — законченной фразой: следом идёт своё предложение */
const sentence = (s: string) => (/[.!?…]$/.test(s.trim()) ? s.trim() : `${s.trim()}.`);

const problems = (n: number) => `${n}${NBSP}${plural(n, 'проблема', 'проблемы', 'проблем')}`;
const questionsWord = (n: number) => `${n}${NBSP}${plural(n, 'вопрос', 'вопроса', 'вопросов')}`;

/** Что сейчас делает анализ (секундомер — отдельно) */
function jobPhase(run: AiRun, hasAnalysis: boolean): string {
  const j = run.job;
  if (!j) return hasAnalysis ? 'Готовлю данные для ИИ…' : 'Идёт анализ ИИ…';
  if (j.status === 'waiting') return `Отправляю чертежи: ${j.imagesReceived} из ${j.imagesExpected}`;
  if (j.status === 'queued') return `В очереди, место ${j.position}`;
  if (j.status === 'running') return 'ИИ проверяет чертежи и заявку…';
  return 'Готовлю данные для ИИ…';
}

/** Секундомер, пока идёт анализ */
function useNow(on: boolean): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!on) return;
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, [on]);
  return now;
}

async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    // запасной путь: выделение во временном поле
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.setAttribute('readonly', '');
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    let ok = false;
    try {
      ok = document.execCommand('copy');
    } catch {
      ok = false;
    }
    ta.remove();
    return ok;
  }
}

// ---------- модель карточки ----------

function useCardModel() {
  const d = useDerived();
  const order = useStore((s) => s.order);
  const ai = useStore((s) => s.ai);
  const live = useStore((s) => s.prices.live);
  const loaded = useStore((s) => s.prices.loaded);
  const analysis = order.ai?.analysis ?? null;
  const applied = appliedCount(order.ai, order.positions);
  const pending = pendingOffers(order.ai, order.positions).length;
  const enabled = order.positions.filter((p) => !p.disabled);
  const scope = order.aiScope?.length ? new Set(order.aiScope) : null;
  const checked = scope ? enabled.filter((p) => scope.has(p.id)).length : enabled.length;
  const fallback =
    !!analysis && (analysis.fallback === true || (!!ai.server?.model && analysis.model !== ai.server.model && !sameModel(analysis.model, ai.server.model)));
  return { d, order, ai, live, loaded, analysis, applied, pending, enabled, checked, fallback };
}

type Model = ReturnType<typeof useCardModel>;

// ---------- шапка ----------

/** Анализ сделан сегодня: время без даты */
const sameDay = (iso: string) => new Date(iso).toDateString() === new Date().toDateString();

/** Данные запуска: «claude-haiku-5.5 · 24 с · 14:05 · 0,35 ₽», в подсказке — дата и токены */
function Meta({ a }: { a: AiAnalysis }): ReactElement {
  const cost = a.usage?.costRub;
  const usd = a.usage?.costUsd;
  const usage = a.usage ? ` · токенов: ${n0(a.usage.promptTokens)} + ${n0(a.usage.completionTokens)}` : '';
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <span tabIndex={0} className="focus-ring cursor-default truncate rounded-sm text-xs text-muted-foreground tabular-nums">
          {shortModel(a.model)} · {Math.max(1, Math.round(a.durationMs / 1000))}
          {NBSP}с · {sameDay(a.createdAt) ? hhmm(a.createdAt) : dateShort(a.createdAt)}
          {cost != null ? ` · ${n2(cost)}${NBSP}₽` : usd != null ? ` · $${usd < 0.01 ? usd.toFixed(4) : usd.toFixed(3)}` : ''}
        </span>
      </TooltipTrigger>
      <TooltipContent>
        Модель {a.model}, анализ от {dateDay(a.createdAt)} {hhmm(a.createdAt)}
        {usage}
      </TooltipContent>
    </Tooltip>
  );
}

/** Состояние без анализа одной фразой (для свёрнутой строки и телефона) */
function noAnalysisWord(m: Model): string {
  if (m.ai.run) return 'идёт анализ…';
  if (m.loaded && !m.live) return 'статическая версия, без ИИ';
  if (m.ai.server && !m.ai.server.configured) return 'не подключён на сервере';
  if (m.ai.outcome.kind === 'error') return 'анализ не выполнен';
  return 'анализ не выполнялся';
}

/** Плашки статуса: идёт анализ / уверенность, «резервная модель», «Устарел»; без анализа — почему */
function StatusPills({ m }: { m: Model }): ReactElement {
  const { analysis, ai, d } = m;
  const configured = !!ai.server?.configured;
  const now = useNow(!!ai.run);
  const conf = analysis ? CONFIDENCE[analysis.confidence] : null;
  const pills: ReactNode[] = [];
  if (ai.run) {
    pills.push(
      <Pill key="run" tone="ai">
        <Spinner aria-hidden className="size-3.5" />
        {analysis ? 'Обновляется' : 'Идёт анализ'} · {elapsed(now - ai.run.startedAt)}
      </Pill>,
    );
  } else if (ai.pending) {
    pills.push(
      <Pill key="pend" tone="ai">
        <Sparkles aria-hidden />
        Готов новый анализ
      </Pill>,
    );
  }
  if (conf) {
    pills.push(
      <Pill key="conf">
        {conf.icon}
        Уверенность: {conf.word}
      </Pill>,
    );
  } else if (!ai.run && !ai.pending) {
    const off = (m.loaded && !m.live) || (ai.server && !configured) || ai.outcome.kind === 'skipped';
    pills.push(
      ai.outcome.kind === 'error' ? (
        <Pill key="err" tone="danger">
          <OctagonAlert aria-hidden />
          Ошибка анализа
        </Pill>
      ) : (
        <Pill key="none">{off ? 'Без ИИ' : ai.outcome.kind === 'cancelled' ? 'Анализ отменён' : 'Не запускался'}</Pill>
      ),
    );
  }
  if (m.fallback) {
    pills.push(
      <Tooltip key="fb">
        <TooltipTrigger asChild>
          <Pill tone="warn" tabIndex={0} className="focus-ring cursor-default">
            резервная модель
          </Pill>
        </TooltipTrigger>
        <TooltipContent className="max-w-72">Основная модель была недоступна — ответила резервная; анализ может быть менее точным</TooltipContent>
      </Tooltip>,
    );
  }
  if (analysis && d.outdated) {
    pills.push(
      <Tooltip key="old">
        <TooltipTrigger asChild>
          <Pill tone="warn" tabIndex={0} className="focus-ring cursor-default">
            <History aria-hidden />
            Устарел
          </Pill>
        </TooltipTrigger>
        <TooltipContent className="max-w-72">
          Заказ изменился после анализа — изменения ИИ остаются в расчёте.{configured ? '' : ' ИИ сейчас недоступен, обновить анализ нельзя.'}
        </TooltipContent>
      </Tooltip>,
    );
  }
  return <div className="flex min-w-0 flex-wrap items-center gap-1.5">{pills}</div>;
}

/** Меню «⋯»: перезапуск анализа */
function MoreMenu({ m }: { m: Model }): ReactElement {
  const configured = !!m.ai.server?.configured;
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="ghost" size="icon-sm" aria-label="Действия с анализом ИИ" className="text-muted-foreground">
          <Ellipsis aria-hidden />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-64">
        <DropdownMenuItem disabled={!configured || !!m.ai.run} onSelect={() => void runAnalysis()}>
          <RefreshCw aria-hidden />
          <span className="flex flex-col">
            Запустить анализ заново
            {!configured && <span className="text-xs text-muted-foreground">ИИ не подключён на сервере</span>}
          </span>
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

/** «Обновить анализ ИИ» — анализ устарел (заказ менялся после него) и ИИ доступен */
function RefreshButton({ m }: { m: Model }): ReactElement | null {
  if (!m.analysis || !m.d.outdated || m.ai.run || !m.ai.server?.configured) return null;
  return (
    <Button variant="outline" size="sm" onClick={() => void runAnalysis()}>
      <RefreshCw aria-hidden />
      Обновить анализ ИИ
    </Button>
  );
}

/** Шапка карточки: значок, «Анализ ИИ», статус; справа — «Обновить анализ ИИ», «⋯», свернуть */
function Header({ m, open }: { m: Model; open: boolean }): ReactElement {
  const { analysis, ai } = m;
  const configured = !!ai.server?.configured;
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
      <div className="flex items-center gap-2.5">
        <AiTile />
        <h2 className="text-base leading-snug font-semibold tracking-tight">Анализ ИИ</h2>
      </div>
      <StatusPills m={m} />
      {!open && <CollapsedLine m={m} />}
      <div className="ml-auto flex items-center gap-1">
        <RefreshButton m={m} />
        {!analysis && !open && configured && !ai.run && m.enabled.length > 0 && (
          <Button variant="outline" size="sm" onClick={() => void runAnalysis()}>
            <Sparkles aria-hidden className="text-ai" />
            Запустить анализ ИИ
          </Button>
        )}
        <MoreMenu m={m} />
        <CollapsibleTrigger asChild>
          <Button variant="ghost" size="icon-sm" aria-label={open ? 'Свернуть анализ ИИ' : 'Развернуть анализ ИИ'} className="text-muted-foreground">
            {open ? <ChevronUp aria-hidden /> : <ChevronDown aria-hidden />}
          </Button>
        </CollapsibleTrigger>
      </div>
    </div>
  );
}

/** Свёрнутая карточка — счётчики в строке шапки: «⬢ 1 проблема · ▲ 5 проверить · ? 2 вопроса · Применено 4 · ждут решения 3 · ИИ: +1 240 ₽» */
function CollapsedLine({ m }: { m: Model }): ReactElement {
  const { counts } = m.d.attention;
  const q = m.analysis?.questions.length ?? 0;
  const parts: ReactNode[] = [];
  if (!m.analysis) parts.push(<span key="s">{noAnalysisWord(m)}</span>);
  if (counts.problem) parts.push(<Count key="p" icon={<OctagonAlert aria-hidden className="text-danger" />} text={problems(counts.problem)} />);
  if (counts.check) parts.push(<Count key="c" icon={<TriangleAlert aria-hidden className="text-warn" />} text={`${counts.check}${NBSP}проверить`} />);
  if (q) parts.push(<Count key="q" icon={<CircleHelp aria-hidden className="text-muted-foreground" />} text={questionsWord(q)} />);
  if (m.applied) parts.push(<span key="a">Применено {m.applied}</span>);
  if (m.pending) parts.push(<span key="m">ждут решения {m.pending}</span>);
  if (m.analysis && Math.abs(m.d.aiImpact) >= 0.005) parts.push(<span key="d">ИИ: {signedRub(m.d.aiImpact)}</span>);
  if (m.analysis && !counts.problem && !counts.check && !m.pending)
    parts.push(
      <span key="ok" className="inline-flex items-center gap-1 text-ok">
        <CircleCheck aria-hidden className="size-3.5" />
        Всё проверено — можно отправлять клиенту
      </span>,
    );
  return (
    <CollapsibleTrigger asChild>
      <button
        type="button"
        className="focus-ring flex min-w-0 flex-1 basis-80 flex-wrap items-center gap-x-2 gap-y-1 rounded-md px-1 py-0.5 text-left text-[13px] text-muted-foreground tabular-nums hover:text-foreground"
      >
        {parts.map((p, i) => (
          <span key={i} className="inline-flex items-center gap-2">
            {i > 0 && (
              <span aria-hidden className="text-foreground/25">
                ·
              </span>
            )}
            {p}
          </span>
        ))}
      </button>
    </CollapsibleTrigger>
  );
}

function Count({ icon, text }: { icon: ReactNode; text: string }): ReactElement {
  return (
    <span className="inline-flex items-center gap-1 [&>svg]:size-3.5">
      {icon}
      {text}
    </span>
  );
}

// ---------- состояния без готового итога ----------

/** Идёт анализ: этап, секундомер, «Отменить анализ», бегущая полоса и что будет с расчётом */
function Running({ m }: { m: Model }): ReactElement | null {
  const run = m.ai.run;
  const now = useNow(!!run);
  if (!run) return null;
  const o = m.order;
  // заявки нет: вставленная во время анализа перезапускает его один раз (setRequest)
  const noRequest = !(o.request ?? '').trim() && !(o.documents ?? []).length && !(o.requestLines ?? []).length;
  const qtyBanner = m.d.positions.some((p) => !p.disabled && p.guessed.qty); // над итогом уже есть «Вставить заявку»
  const j = run.job;
  const model = j?.status === 'running' ? shortModel(j.model ?? m.ai.server?.model ?? 'ИИ') : null;
  // чертежи отправляются — настоящая доля; иначе — бегущий блик
  const share = j?.status === 'waiting' && j.imagesExpected > 0 ? Math.min(1, j.imagesReceived / j.imagesExpected) : null;
  return (
    <div className="animate-fade-up rounded-xl bg-ai-soft/45 p-3.5 ring-1 ring-ai/15 ring-inset">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <Spinner aria-hidden className="text-ai" />
        {/* живая область — только этап: секундомер рядом не зачитывается каждую секунду */}
        <span role="status" className="text-sm font-medium">
          {jobPhase(run, !!m.analysis)}
        </span>
        <span className="text-xs text-muted-foreground tabular-nums">
          {model && `${model} · обычно 20–60${NBSP}с · `}
          {elapsed(now - run.startedAt)}
        </span>
        <Button variant="ghost" size="xs" className="ml-auto text-muted-foreground hover:text-foreground" onClick={cancelAnalysis}>
          Отменить анализ
        </Button>
      </div>
      <div aria-hidden className="mt-3 h-1 overflow-hidden rounded-full bg-ai/12">
        {share != null ? (
          <div className="h-full rounded-full bg-ai transition-[width] duration-300 ease-out-soft" style={{ width: `${Math.max(4, share * 100)}%` }} />
        ) : (
          <div
            className="animate-shimmer h-full w-full"
            style={{ backgroundImage: 'linear-gradient(90deg, transparent 0%, color-mix(in oklch, var(--ai) 75%, transparent) 50%, transparent 100%)' }}
          />
        )}
      </div>
      <p className="mt-2.5 text-xs leading-relaxed text-muted-foreground">
        {m.analysis
          ? 'Пока идёт анализ, в расчёте — прежние решения ИИ.'
          : 'Сейчас на экране предварительный расчёт по файлам. Когда анализ закончится, его правки применятся сами, если вы не меняли заказ; иначе — по кнопке.'}
      </p>
      {run.restarted ? (
        <p className="mt-1 text-xs text-muted-foreground">Заявка добавлена — анализ перезапущен с ней.</p>
      ) : noRequest && qtyBanner ? (
        <p className="mt-1 text-xs text-muted-foreground">Вставленная заявка перезапустит анализ — ИИ сверит с ней количество.</p>
      ) : (
        noRequest && (
          <div className="mt-2.5 flex flex-wrap items-center gap-x-2 gap-y-1 rounded-lg bg-warn-soft px-3 py-2 text-sm ring-1 ring-warn/25 ring-inset">
            <TriangleAlert aria-hidden className="size-4 shrink-0 text-warn" />
            <span>Заявки нет — ИИ не с чем сверить количество.</span>
            <Button variant="link" size="sm" className="h-auto px-0 font-semibold" onClick={() => openSheet({ kind: 'request', section: 'request' })}>
              Вставить заявку
            </Button>
            <span className="text-xs text-muted-foreground">анализ начнётся заново с ней</span>
          </div>
        )
      )}
    </div>
  );
}

/** Нет анализа: ровно одно из состояний (статическая версия, не подключён, ошибка, не запускался, нет деталей) */
function NoAnalysis({ m }: { m: Model }): ReactElement | null {
  const { ai } = m;
  const book = useStore((s) => s.prices.book);
  if (m.analysis || ai.run || ai.pending) return null;
  if (!m.enabled.some((p) => p.qty > 0)) return <p className="text-sm text-muted-foreground">В заказе нет деталей для анализа.</p>;
  if (m.loaded && !m.live) {
    return (
      <Alert className="border-0 bg-surface">
        <CloudOff aria-hidden className="text-muted-foreground" />
        <AlertTitle>Статическая версия без сервера</AlertTitle>
        <AlertDescription>ИИ и обновление цен недоступны; цены — из снимка от {dateDay(book.updatedAt)}.</AlertDescription>
      </Alert>
    );
  }
  if (ai.server && !ai.server.configured) {
    return (
      <Alert className="border-0 bg-surface">
        <Unplug aria-hidden className="text-muted-foreground" />
        <AlertTitle>ИИ не подключён на сервере</AlertTitle>
        <AlertDescription>Расчёт сделан без проверки ИИ. Сверьте количество с заявкой вручную.</AlertDescription>
      </Alert>
    );
  }
  if (ai.outcome.kind === 'error') {
    return (
      <div role="alert" className="flex flex-wrap items-center gap-x-3 gap-y-2 rounded-xl bg-danger-soft/70 px-3.5 py-3 ring-1 ring-danger/15 ring-inset">
        <OctagonAlert aria-hidden className="size-4 shrink-0 self-start text-danger max-sm:mt-0.5 sm:self-center" />
        <div className="min-w-0 flex-1 basis-64">
          <div className="text-sm font-medium text-danger">Анализ ИИ не выполнен</div>
          <p className="text-[13px] text-foreground/80">{sentence(ai.outcome.message)} Цена посчитана по чертежам, без проверки.</p>
        </div>
        <Button variant="outline" size="sm" onClick={() => void runAnalysis()}>
          <RefreshCw aria-hidden />
          Повторить
        </Button>
      </div>
    );
  }
  return (
    <div className="flex flex-wrap items-center gap-3 rounded-xl bg-surface px-3.5 py-3">
      <Sparkles aria-hidden className="size-4 text-muted-foreground" />
      <span className="text-sm text-muted-foreground">Анализ ИИ не выполнялся</span>
      <Button variant="outline" size="sm" className="ml-auto" disabled={!ai.server?.configured} onClick={() => void runAnalysis()}>
        <Sparkles aria-hidden className="text-ai" />
        Запустить анализ ИИ
      </Button>
    </div>
  );
}

// ---------- итог ----------

/** Итог ИИ: до 3 строк, длинный — «Читать полностью» */
function Summary({ text, clamp }: { text: string; clamp: boolean }): ReactElement {
  const ref = useRef<HTMLDivElement>(null);
  const [full, setFull] = useState(false);
  const [long, setLong] = useState(false);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el || !clamp || full) return;
    // обрезан, если содержимое выше видимых трёх строк
    const check = () => setLong(el.scrollHeight - el.clientHeight > 2);
    check();
    const ro = new ResizeObserver(check);
    ro.observe(el);
    return () => ro.disconnect();
  }, [clamp, full, text]);
  return (
    <div>
      <div ref={ref} className={cn('max-w-[110ch] text-sm leading-relaxed text-pretty text-foreground/90', clamp && !full && 'line-clamp-3')}>
        <AiText text={text} evidence />
      </div>
      {clamp && (long || full) && (
        <button type="button" onClick={() => setFull((v) => !v)} className="focus-ring mt-1 rounded-sm text-xs font-medium text-muted-foreground hover:text-foreground">
          {full ? 'Свернуть' : 'Читать полностью'}
        </button>
      )}
    </div>
  );
}

/** Как ИИ изменил расчёт: «ИИ изменил цену клиенту: +2 905 ₽ · Применено 1 · ждут решения 8» */
function Impact({ m }: { m: Model }): ReactElement | null {
  const impact = m.d.aiImpact;
  if (!m.analysis || (m.applied === 0 && Math.abs(impact) < 0.005)) return null;
  const toApplied = () => {
    setFilter('ai');
    setTab('positions');
  };
  return (
    <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[13px] text-muted-foreground tabular-nums">
      <span>
        ИИ изменил цену клиенту: <span className="font-semibold text-foreground">{signedRub(impact)}</span>
      </span>
      {m.applied > 0 && (
        <>
          <span aria-hidden className="text-foreground/25">
            ·
          </span>
          <Button variant="link" size="xs" className="h-auto px-0 text-[13px] text-ai" title="Показать позиции, изменённые ИИ" onClick={toApplied}>
            Применено {m.applied}
          </Button>
        </>
      )}
      {m.pending > 0 && (
        <>
          <span aria-hidden className="text-foreground/25">
            ·
          </span>
          <span>ждут решения {m.pending}</span>
        </>
      )}
      {m.applied > 0 && (
        <Button variant="ghost" size="xs" className="h-6 text-muted-foreground hover:text-foreground" onClick={revertAllAi}>
          <Undo2 aria-hidden />
          Отменить изменения ИИ
        </Button>
      )}
    </div>
  );
}

// ---------- «Требует внимания» ----------

/** Счётчики проблем и замечаний — фильтр таблицы «Требуют внимания»; вопросы — к блоку вопросов */
function Counters({ m, words, onQuestions }: { m: Model; words: boolean; onQuestions?: () => void }): ReactElement | null {
  const { counts } = m.d.attention;
  const q = m.analysis?.questions.length ?? 0;
  const toAttention = () => {
    setFilter('attention');
    setTab('positions');
  };
  if (!counts.problem && !counts.check && !(onQuestions && q)) return null;
  const chip =
    'focus-ring inline-flex h-6 items-center gap-1 rounded-full bg-surface px-2 text-xs font-medium tabular-nums ring-1 ring-foreground/8 ring-inset transition-colors hover:bg-muted [&>svg]:size-3.5';
  return (
    <div className="flex flex-wrap items-center gap-1.5">
      {counts.problem > 0 && (
        <button type="button" className={chip} onClick={toAttention} title="Показать позиции, которые требуют внимания">
          <OctagonAlert aria-hidden className="text-danger" />
          {words ? problems(counts.problem) : counts.problem}
          {!words && <span className="sr-only">{plural(counts.problem, 'проблема', 'проблемы', 'проблем')}</span>}
        </button>
      )}
      {counts.check > 0 && (
        <button type="button" className={chip} onClick={toAttention} title="Показать позиции, которые требуют внимания">
          <TriangleAlert aria-hidden className="text-warn" />
          {counts.check}
          {words ? `${NBSP}проверить` : <span className="sr-only">проверить</span>}
        </button>
      )}
      {onQuestions && q > 0 && (
        <button type="button" className={chip} onClick={onQuestions} title="К вопросам клиенту">
          <CircleHelp aria-hidden className="text-muted-foreground" />
          {questionsWord(q)}
        </button>
      )}
    </div>
  );
}

/** «Принять все предложения (M) · Δ» и «Разобрать по очереди (N)»; всё разобрано — «Всё проверено» */
function Ctas({ m, wide }: { m: Model; wide?: boolean }): ReactElement | null {
  const delta = useAcceptAllDelta(m.pending > 0);
  const open = m.d.attention.open.length;
  if (!m.pending && !open) return null;
  return (
    <>
      {m.pending > 0 && (
        <Button variant="outline" size="sm" className={cn('text-ai tabular-nums hover:text-ai', wide && 'h-9 flex-1')} onClick={acceptAllPending}>
          <Sparkles aria-hidden />
          Принять все предложения ({m.pending})
          {delta != null && Math.abs(delta) >= 0.005 && <span className="font-normal opacity-75">· {signedRub(delta)}</span>}
        </Button>
      )}
      {open > 0 && (
        <Button size="sm" className={cn('tabular-nums', wide && 'h-9 flex-1')} onClick={startTriage}>
          <ListChecks aria-hidden />
          Разобрать по очереди ({open})
        </Button>
      )}
    </>
  );
}

/** Итог разбора под списком: всё проверено или предложения ИИ ещё ждут решения */
function DoneNote({ m }: { m: Model }): ReactElement | null {
  if (!m.d.attention.done) return null;
  if (m.pending > 0) {
    // замечания закрыты, а предложения ИИ ещё ждут решения — «Принять все предложения» выше или чипы в таблице
    return (
      <p className="flex items-center gap-2 text-sm text-muted-foreground tabular-nums">
        <TriangleAlert aria-hidden className="size-4 shrink-0 text-warn" />
        {m.pending}
        {NBSP}
        {plural(m.pending, 'предложение', 'предложения', 'предложений')} ИИ {plural(m.pending, 'ждёт', 'ждут', 'ждут')} решения
      </p>
    );
  }
  return (
    <p className="flex items-center gap-2 text-sm font-medium text-ok">
      <span className="grid size-5 place-items-center rounded-full bg-ok-soft">
        <CircleCheck aria-hidden className="size-3.5" />
      </span>
      Всё проверено — можно отправлять клиенту
    </p>
  );
}

/** Список в прокрутке (до 28rem) с затуханием снизу, пока есть что прокручивать */
function FadeScroll({ children }: { children: ReactNode }): ReactElement {
  const [more, setMore] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const vp = root.current?.querySelector<HTMLElement>('[data-slot=scroll-area-viewport]');
    if (!vp) return;
    const check = () => setMore(vp.scrollHeight - vp.scrollTop - vp.clientHeight > 4);
    check();
    vp.addEventListener('scroll', check, { passive: true });
    const ro = new ResizeObserver(check);
    ro.observe(vp);
    if (vp.firstElementChild) ro.observe(vp.firstElementChild);
    return () => {
      vp.removeEventListener('scroll', check);
      ro.disconnect();
    };
  }, []);
  return (
    <div className="relative">
      <ScrollArea ref={root} className="-mx-2 px-2 *:data-[slot=scroll-area-viewport]:max-h-112">
        {children}
      </ScrollArea>
      {more && <div aria-hidden className="pointer-events-none absolute inset-x-0 bottom-0 h-10 bg-linear-to-t from-card to-transparent" />}
    </div>
  );
}

/** «Требует внимания»: заголовок со счётчиками и кнопками разбора, первые TOP строк, «Показать ещё» */
function AttentionColumn({ m, flat }: { m: Model; flat?: boolean }): ReactElement {
  const { attention } = m.d;
  const { counts } = attention;
  const [all, setAll] = useState(false);
  const rows = totalRows(attentionBlocks(attention));
  const hidden = Math.max(0, rows - TOP);
  const headId = 'ai-attention-h';
  return (
    <section aria-labelledby={headId} className="@container/att min-w-0">
      <div className="mb-2 flex flex-wrap items-center gap-x-3 gap-y-2">
        <div className="flex items-baseline gap-2">
          <h3 id={headId} className="text-sm font-semibold">
            Требует внимания
          </h3>
          {/* на десктопе число — в счётчиках по важности рядом (они же фильтр таблицы) */}
          {flat && <span className="text-sm text-muted-foreground tabular-nums">{attention.open.length}</span>}
        </div>
        {!flat && <Counters m={m} words={false} />}
        {counts.total > 0 && counts.resolved > 0 && (
          <span className="text-xs text-muted-foreground tabular-nums">
            решено {counts.resolved} из {counts.total}
          </span>
        )}
        {/* узкая колонка — кнопки отдельной строкой от левого края, широкая — справа, над действиями строк */}
        {!flat && (
          <div className="flex flex-wrap items-center gap-2 @max-2xl/att:basis-full @2xl/att:ml-auto">
            <Ctas m={m} />
          </div>
        )}
      </div>
      {rows > 0 &&
        (flat ? (
          <AttentionList />
        ) : all ? (
          <FadeScroll>
            <AttentionList />
          </FadeScroll>
        ) : (
          <AttentionList limit={TOP} />
        ))}
      {!flat && hidden > 0 && (
        <button
          type="button"
          onClick={() => setAll((v) => !v)}
          aria-expanded={all}
          className="focus-ring mt-1.5 inline-flex items-center gap-1 rounded-md px-1.5 py-1 text-xs font-medium text-muted-foreground tabular-nums hover:bg-surface hover:text-foreground"
        >
          {all ? <ChevronUp aria-hidden className="size-3.5" /> : <ChevronDown aria-hidden className="size-3.5" />}
          {all ? 'Свернуть' : `Показать ещё ${hidden}`}
        </button>
      )}
      {attention.done && (
        <div className={cn(rows > 0 && 'mt-2')}>
          <DoneNote m={m} />
        </div>
      )}
    </section>
  );
}

// ---------- вопросы, риски, рекомендации ----------

function QuestionsBlock({ a, id }: { a: AiAnalysis; id: string }): ReactElement {
  const on = useStore((s) => s.ui.quoteQuestions);
  const n = a.questions.length;
  const copy = async () => {
    const ok = await copyText(a.questions.map((q, i) => `${i + 1}. ${q}`).join('\n'));
    if (ok) toast.success('Вопросы скопированы');
    else toast.error('Не удалось скопировать');
  };
  return (
    <section id={id} tabIndex={-1} aria-label="Вопросы клиенту" className="min-w-0 rounded-md outline-none">
      <div className="mb-1.5 flex items-center gap-2">
        <h3 className="text-sm font-semibold whitespace-nowrap">Вопросы клиенту</h3>
        <span className="text-sm text-muted-foreground tabular-nums">{n}</span>
        {n > 0 && (
          <Button
            variant="ghost"
            size="xs"
            aria-label="Скопировать вопросы"
            title="Скопировать вопросы"
            className="ml-auto text-muted-foreground hover:text-foreground"
            onClick={() => void copy()}
          >
            <Copy aria-hidden />
            Скопировать
          </Button>
        )}
      </div>
      {n ? (
        <>
          <ol className="space-y-1.5 text-[13px] leading-snug">
            {a.questions.map((q, i) => (
              <li key={i} className="flex gap-2">
                <span aria-hidden className="mt-px grid size-4 shrink-0 place-items-center rounded-full bg-card text-[10px] font-semibold text-muted-foreground tabular-nums ring-1 ring-foreground/10">
                  {i + 1}
                </span>
                <AiText text={q} className="min-w-0" />
              </li>
            ))}
          </ol>
          <label className="mt-2.5 flex w-fit cursor-pointer items-center gap-2 text-[13px] text-muted-foreground hover:text-foreground">
            <Checkbox checked={on} onCheckedChange={(v) => setQuoteQuestions(v === true)} />в текст для клиента
          </label>
        </>
      ) : (
        <p className="text-[13px] text-muted-foreground">Вопросов нет.</p>
      )}
    </section>
  );
}

function ListBlock({ title, items, defaultOpen }: { title: string; items: string[]; defaultOpen: boolean }): ReactElement | null {
  const [open, setOpen] = useState(defaultOpen);
  if (!items.length) return null;
  return (
    <Collapsible open={open} onOpenChange={setOpen}>
      <CollapsibleTrigger asChild>
        <button type="button" className="focus-ring -ml-1 inline-flex items-center gap-1.5 rounded-md py-0.5 pr-1.5 pl-1 text-sm font-semibold hover:bg-card/70">
          {open ? <ChevronDown aria-hidden className="size-3.5 text-muted-foreground" /> : <ChevronRight aria-hidden className="size-3.5 text-muted-foreground" />}
          {title}
          <span className="font-normal text-muted-foreground tabular-nums">{items.length}</span>
        </button>
      </CollapsibleTrigger>
      <CollapsibleContent>
        <ul className="mt-1 list-disc space-y-1 pl-5 text-[13px] leading-snug marker:text-muted-foreground/60">
          {items.map((x, i) => (
            <li key={i}>
              <AiText text={x} />
            </li>
          ))}
        </ul>
      </CollapsibleContent>
    </Collapsible>
  );
}

/** Боковая плашка: вопросы клиенту, риски, рекомендации (в узкой карточке риски свёрнуты — карточка ниже) */
function Aside({ a, qid, flat }: { a: AiAnalysis; qid: string; flat?: boolean }): ReactElement {
  return (
    <aside className="min-w-0 space-y-3 self-start rounded-xl bg-surface p-3.5">
      <QuestionsBlock a={a} id={qid} />
      {(a.risks.length > 0 || a.recommendations.length > 0) && (
        <div className="space-y-1.5 border-t border-foreground/6 pt-3">
          <ListBlock title="Риски" items={a.risks} defaultOpen={!!flat} />
          <ListBlock title="Рекомендации" items={a.recommendations} defaultOpen={!!flat} />
        </div>
      )}
    </aside>
  );
}

// ---------- подвал: что видел ИИ и данные запуска ----------

function Provenance({ m, strip }: { m: Model; strip?: boolean }): ReactElement | null {
  const [ctxOpen, setCtxOpen] = useState(false);
  const { analysis } = m;
  if (!analysis) return null;
  const missing = m.enabled.length - m.checked;
  const toUnchecked = () => {
    setFilter('unchecked');
    setTab('positions');
  };
  return (
    <Collapsible open={ctxOpen} onOpenChange={setCtxOpen} className={cn(strip ? 'border-t bg-surface/60 px-5 py-2' : 'border-t pt-3')}>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted-foreground">
        <CollapsibleTrigger asChild>
          <button type="button" className="focus-ring -ml-1 inline-flex items-center gap-1 rounded-md py-1 pr-1.5 pl-1 font-medium hover:bg-card/70 hover:text-foreground">
            {ctxOpen ? <ChevronDown aria-hidden className="size-3.5" /> : <ChevronRight aria-hidden className="size-3.5" />}
            Что видел ИИ
          </button>
        </CollapsibleTrigger>
        {missing > 0 && (
          <span className="tabular-nums">
            ИИ проверил {m.checked} из {m.enabled.length} {plural(m.enabled.length, 'позиции', 'позиций', 'позиций')} ·{' '}
            <Button variant="link" size="xs" className="h-auto px-0 text-xs" onClick={toUnchecked}>
              Показать непроверенные
            </Button>
          </span>
        )}
        <span className="ml-auto flex min-w-0 items-center">
          <Meta a={analysis} />
        </span>
      </div>
      <CollapsibleContent className="pt-2 pb-2">
        <AiContextView />
      </CollapsibleContent>
    </Collapsible>
  );
}

// ---------- тело ----------

function Body({ m, flat }: { m: Model; flat?: boolean }): ReactElement {
  const { analysis, ai } = m;
  const qid = 'ai-questions';
  const toQuestions = () => {
    const el = document.getElementById(qid);
    el?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    el?.focus({ preventScroll: true });
  };
  return (
    <div className="space-y-4">
      <PendingAiBanner />
      <Running m={m} />
      <NoAnalysis m={m} />
      <div className={cn('space-y-5', ai.run && analysis && 'opacity-60 transition-opacity')}>
        {analysis && (
          <div className="space-y-2">
            <Summary text={analysis.summary} clamp={!flat} />
            <Impact m={m} />
            {flat && <Counters m={m} words onQuestions={toQuestions} />}
          </div>
        )}
        {!analysis && flat && <Counters m={m} words />}
        <div className={cn('grid gap-x-8 gap-y-5', analysis && !flat && 'lg:grid-cols-[minmax(0,1.7fr)_minmax(0,1fr)]')}>
          <AttentionColumn m={m} flat={flat} />
          {analysis && <Aside a={analysis} qid={qid} flat={flat} />}
        </div>
      </div>
    </div>
  );
}

// ---------- карточка ----------

/** Тонкая фиолетовая линия по верхнему краю и едва заметное свечение за значком — «это ИИ», без яркого фона */
function Accent(): ReactElement {
  return (
    <>
      <div aria-hidden className="pointer-events-none absolute inset-x-0 top-0 h-px bg-linear-to-r from-transparent via-ai/50 to-transparent" />
      <div aria-hidden className="pointer-events-none absolute -top-20 -left-16 size-56 rounded-full bg-ai/7 blur-3xl dark:bg-ai/6" />
    </>
  );
}

function DesktopCard(): ReactElement {
  const m = useCardModel();
  const pref = useStore((s) => s.ui.aiCardOpen);
  const auto = m.d.attention.counts.problem > 0 || !!m.ai.run || !!m.ai.pending;
  // раскрылась сама — не схлопывается, когда последняя проблема решена (таблица не прыгает под рукой)
  const [held, setHeld] = useState(false);
  if (auto && !held) setHeld(true);
  const open = pref ?? (auto || held);
  return (
    <Card id="ai-card" role="region" aria-label="Анализ ИИ" className="relative scroll-mt-28 gap-0 py-0">
      <Accent />
      <Collapsible open={open} onOpenChange={setAiCardOpen}>
        <div className="relative px-5 py-3.5">
          <Header m={m} open={open} />
        </div>
        <CollapsibleContent className="relative">
          <div className="px-5 pt-0.5 pb-5">
            <Body m={m} />
          </div>
          <Provenance m={m} strip />
        </CollapsibleContent>
      </Collapsible>
    </Card>
  );
}

function PhoneCard(): ReactElement {
  const m = useCardModel();
  const [open, setOpen] = useState(false);
  const sheet = useStore((s) => s.ui.sheet);
  const now = useNow(!!m.ai.run);
  const { counts } = m.d.attention;
  // карточка позиции открылась (переход из замечания) — нижняя панель ИИ уступает место
  useEffect(() => {
    if (sheet) setOpen(false);
  }, [sheet]);
  // без анализа — сначала почему (ошибка, не подключён…), потом счётчики замечаний по файлам
  const parts = [
    m.ai.run ? `идёт анализ… ${elapsed(now - m.ai.run.startedAt)}` : m.analysis ? '' : noAnalysisWord(m),
    counts.problem ? problems(counts.problem) : '',
    counts.check ? `${counts.check}${NBSP}проверить` : '',
    m.pending ? `ждут решения ${m.pending}` : '',
  ].filter(Boolean);
  const line = parts.length ? parts.join(' · ') : 'замечаний нет';
  const tone = counts.problem ? 'text-danger' : counts.check ? 'text-warn' : null;
  const hasCtas = m.pending > 0 || m.d.attention.open.length > 0;
  return (
    <div id="ai-card" className="scroll-mt-28">
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="focus-ring surface-card relative flex min-h-14 w-full items-center gap-3 overflow-hidden px-3 py-2.5 text-left"
        aria-haspopup="dialog"
      >
        <span aria-hidden className="pointer-events-none absolute inset-x-0 top-0 h-px bg-linear-to-r from-transparent via-ai/50 to-transparent" />
        <AiTile />
        <span className="min-w-0 flex-1">
          <span className="block text-sm leading-tight font-semibold">Анализ ИИ</span>
          <span className="mt-0.5 flex min-w-0 items-center gap-1.5 text-xs text-muted-foreground tabular-nums">
            {m.ai.run ? (
              <Spinner aria-hidden className="size-3 shrink-0 text-ai" />
            ) : (
              tone && (counts.problem ? <OctagonAlert aria-hidden className={cn('size-3 shrink-0', tone)} /> : <TriangleAlert aria-hidden className={cn('size-3 shrink-0', tone)} />)
            )}
            <span className="truncate">{line}</span>
          </span>
        </span>
        <ChevronRight aria-hidden className="size-4 shrink-0 text-muted-foreground" />
      </button>
      <Sheet open={open} onOpenChange={setOpen}>
        <SheetContent
          side="bottom"
          className="gap-0 p-0 data-[side=bottom]:h-[92dvh] data-[side=bottom]:rounded-t-2xl"
          // фокус — на саму панель: первая подсказка (модель, время) не всплывает при открытии
          onOpenAutoFocus={(e) => {
            e.preventDefault();
            (e.currentTarget as HTMLElement | null)?.focus({ preventScroll: true });
          }}
        >
          <SheetHeader className="gap-2.5 border-b px-4 pt-4 pb-3">
            <SheetTitle className="flex items-center gap-2.5 pr-8">
              <AiTile size="sm" />
              Анализ ИИ
            </SheetTitle>
            <SheetDescription className="sr-only">Итог анализа, замечания и вопросы клиенту</SheetDescription>
            <div className="flex flex-wrap items-center gap-2">
              <StatusPills m={m} />
              <div className="ml-auto flex items-center gap-1">
                <RefreshButton m={m} />
                <MoreMenu m={m} />
              </div>
            </div>
          </SheetHeader>
          <div className="min-h-0 flex-1 overflow-y-auto px-4 py-4">
            <Body m={m} flat />
            {m.analysis && (
              <div className="mt-5">
                <Provenance m={m} />
              </div>
            )}
          </div>
          {hasCtas && (
            <div className="flex flex-wrap gap-2 border-t bg-popover px-4 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
              <Ctas m={m} wide />
            </div>
          )}
        </SheetContent>
      </Sheet>
    </div>
  );
}

export function AiCard(): ReactElement {
  const phone = useMediaQuery('(max-width: 767px)');
  return phone ? <PhoneCard /> : <DesktopCard />;
}
