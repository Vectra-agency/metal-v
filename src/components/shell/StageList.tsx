// Список этапов расчёта (ui-spec §2.5): шаги на вертикальной линии — узел состояния · этап и подробности · время.
// Один и тот же — на экране обработки и в «Заявка и документы» → «Ход расчёта» (там с кнопками: обновить цены,
// отменить / запустить анализ ИИ).
// Итог «Расчёта» — живой (по текущим числам, не снимок конца запуска). До запуска в этой вкладке (заказ после
// перезагрузки или «Вернуть») этапы выводятся из состояния, как пилюли в шапке (ui-spec §2.2.1).
import { useEffect, useMemo, useState, type ReactElement } from 'react';
import { cn } from '@/lib/utils.ts';
import { Button } from '@/components/ui/button.tsx';
import { Progress } from '@/components/ui/progress.tsx';
import { Spinner } from '@/components/ui/spinner.tsx';
import { Check, RefreshCw, Sparkles, X } from '@/components/common/icons.ts';
import { Minus } from 'lucide-react';
import { dateDay, dateShort, hhmm, n1, NBSP, plural, thick } from '@/format.ts';
import { calcDetail, STAGE_ORDER, type Stage, type StageId, type Stages, type StageStatus } from '@/pipeline.ts';
import { pairAge, pairFetchedAt } from '@/prices.ts';
import { closeSheet, setTab } from '@/store/actions.ts';
import { useDerived } from '@/store/derived.tsx';
import { cancelAnalysis, jobDetail, readyText, refreshPrices, runAnalysis, shortModel } from '@/store/pipelineActions.ts';
import { useStore } from '@/store/store.ts';

/** Текущее время, обновляется раз в ms, пока active (секундомер анализа ИИ) */
export function useNow(active: boolean, ms = 1000): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!active) return;
    setNow(Date.now());
    const t = setInterval(() => setNow(Date.now()), ms);
    return () => clearInterval(t);
  }, [active, ms]);
  return active ? now : Date.now();
}

/** Кнопка «Обновить цены»: недоступна без сервера, без позиций, во время обновления и 15 мин после «я не робот» */
export function usePriceRefresh(): { disabled: boolean; busy: string | null; note: string | null } {
  const live = useStore((s) => s.prices.live);
  const loaded = useStore((s) => s.prices.loaded);
  const busy = useStore((s) => s.prices.busy);
  const stageRunning = useStore((s) => s.pipeline.stages.prices.status === 'running');
  const blockedUntil = useStore((s) => s.prices.blockedUntil);
  const hasPositions = useStore((s) => s.order.positions.length > 0);
  const now = useNow(!!blockedUntil && blockedUntil > Date.now(), 15_000);
  const blocked = !!blockedUntil && blockedUntil > now;
  const disabled = !loaded || !live || !hasPositions || !!busy || stageRunning || blocked;
  const note = blocked ? `Можно повторить в ${hhmm(blockedUntil)}` : null;
  return { disabled, busy: busy ?? (stageRunning ? 'Проверяю свежесть цен…' : null), note };
}

const STATUS_WORD: Record<StageStatus, string> = { pending: 'ожидает', running: 'идёт', done: 'готово', skipped: 'пропущено', error: 'ошибка' };

/** Узел этапа на линии: готово — галочка, идёт — спиннер, ждёт — номер шага, пропущен — минус, ошибка — крестик */
export function StageIcon({ status, n, className }: { status: StageStatus; n: number; className?: string }): ReactElement {
  const cls = cn('relative grid size-6 shrink-0 place-items-center rounded-full text-[0.6875rem] font-semibold tabular-nums [&_svg]:size-3.5', className);
  if (status === 'running') {
    return (
      <span aria-hidden className={cn(cls, 'bg-card text-foreground shadow-xs ring-1 ring-foreground/15')}>
        <Spinner role="presentation" aria-label={undefined} />
      </span>
    );
  }
  if (status === 'done') {
    return (
      <span aria-hidden className={cn(cls, 'bg-ok-soft text-ok ring-1 ring-ok/20 ring-inset')}>
        <Check strokeWidth={2.75} />
      </span>
    );
  }
  if (status === 'skipped') {
    return (
      <span aria-hidden className={cn(cls, 'bg-muted text-muted-foreground')}>
        <Minus strokeWidth={2.5} />
      </span>
    );
  }
  if (status === 'error') {
    return (
      <span aria-hidden className={cn(cls, 'bg-danger-soft text-danger ring-1 ring-danger/25 ring-inset')}>
        <X strokeWidth={2.75} />
      </span>
    );
  }
  return (
    <span aria-hidden className={cn(cls, 'bg-card text-muted-foreground ring-1 ring-border ring-inset')}>
      {n}
    </span>
  );
}

/** Текст идущего этапа — с бегущим бликом (без анимации — просто текст) */
function ShimmerText({ children }: { children: string }): ReactElement {
  return (
    <span
      className="animate-shimmer bg-clip-text text-transparent"
      style={{
        backgroundImage:
          'linear-gradient(90deg, var(--foreground) 0%, var(--foreground) 38%, color-mix(in oklch, var(--foreground) 35%, transparent) 50%, var(--foreground) 62%, var(--foreground) 100%)',
      }}
    >
      {children}
    </span>
  );
}

/** «1,8 с» — только для завершённых этапов */
function duration(s: Stage): string | null {
  if (s.status === 'pending' || s.status === 'running' || s.startedAt == null || s.finishedAt == null) return null;
  const sec = (s.finishedAt - s.startedAt) / 1000;
  return sec >= 0.05 ? `${n1(sec)}${NBSP}с` : null;
}

/** Идёт этап (чтение файлов, цены) — живой секундомер; диктору не читается: тикает каждые 0,1 с */
function LiveTime({ from }: { from: number }): ReactElement {
  const now = useNow(true, 100);
  return <span aria-hidden>{`${n1(Math.max(0, now - from) / 1000)}${NBSP}с`}</span>;
}

/** Подробности этапа: для идущих — живые (прогресс чтения, отправка чертежей, секундомер ИИ) */
function Detail({ stage }: { stage: Stage }): ReactElement {
  const parse = useStore((s) => s.pipeline.parse);
  const run = useStore((s) => s.ai.run);
  const model = useStore((s) => s.ai.server?.model ?? null);
  const aiRunning = stage.id === 'ai' && stage.status === 'running' && !!run;
  const now = useNow(aiRunning);
  if (stage.id === 'files' && stage.status === 'running' && parse && parse.total > 0) {
    return (
      <div className="flex flex-col gap-1.5">
        <span className="truncate">{parse.done ? `Читаю ${parse.done} из ${parse.total}: ${parse.file}` : 'Читаю файлы…'}</span>
        <Progress value={(parse.done / parse.total) * 100} aria-label="Чтение файлов" className="h-1.5" />
      </div>
    );
  }
  if (aiRunning && run) {
    const job = run.job;
    return (
      <div className="flex flex-col gap-1.5">
        <span>{jobDetail(job, run.startedAt, model, now)}</span>
        {job?.status === 'waiting' && job.imagesExpected > 0 && (
          <Progress value={(job.imagesReceived / job.imagesExpected) * 100} aria-label="Отправка чертежей" className="h-1.5" />
        )}
      </div>
    );
  }
  return <span className={cn(stage.status === 'error' && 'text-danger')}>{stage.detail || (stage.status === 'pending' ? 'Ожидает' : '')}</span>;
}

function PricesActions(): ReactElement {
  const r = usePriceRefresh();
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
      <Button variant="outline" size="xs" disabled={r.disabled} onClick={() => void refreshPrices()}>
        {r.busy ? <Spinner data-icon="inline-start" /> : <RefreshCw data-icon="inline-start" />}
        Обновить цены
      </Button>
      <Button
        variant="link"
        size="xs"
        className="px-0 text-muted-foreground underline hover:text-foreground"
        onClick={() => {
          setTab('prices');
          closeSheet();
        }}
      >
        Открыть вкладку «Цены mc.ru»
      </Button>
      {r.note && <span className="text-xs text-muted-foreground">{r.note}</span>}
    </div>
  );
}

function AiActions(): ReactElement | null {
  const running = useStore((s) => !!s.ai.run || s.pipeline.stages.ai.status === 'running');
  const outcome = useStore((s) => s.ai.outcome.kind);
  const hasAi = useStore((s) => !!s.order.ai);
  const configured = useStore((s) => !!s.ai.server?.configured);
  const busy = useStore((s) => s.pipeline.busy);
  const hasPositions = useStore((s) => s.order.positions.length > 0);
  const { outdated } = useDerived();
  if (running) {
    return (
      <Button variant="ghost" size="xs" onClick={cancelAnalysis}>
        Отменить анализ
      </Button>
    );
  }
  if (!configured || !hasPositions) return null;
  const label = outcome === 'error' ? 'Повторить' : hasAi && outdated ? 'Обновить анализ ИИ' : !hasAi ? 'Запустить анализ ИИ' : null;
  if (!label) return null;
  return (
    <Button variant="outline" size="xs" disabled={busy} onClick={() => void runAnalysis()}>
      {label === 'Повторить' ? <RefreshCw data-icon="inline-start" /> : <Sparkles data-icon="inline-start" />}
      {label}
    </Button>
  );
}

const ACTIONS: Partial<Record<StageId, () => ReactElement | null>> = { prices: PricesActions, ai: AiActions };

/** «16.10» */
const ddmm = (w: string | number | null | undefined) => (w ? dateDay(w).slice(0, 5) : '—');

/** Этапы для списка: итог расчёта — по текущим числам; до запуска в этой вкладке — из состояния заказа */
function useStageRows(): Stages {
  const stages = useStore((s) => s.pipeline.stages);
  const busy = useStore((s) => s.pipeline.busy || s.pipeline.processing);
  const n = useStore((s) => s.order.positions.length);
  const docs = useStore((s) => s.order.documents?.length ?? 0);
  const loaded = useStore((s) => s.prices.loaded);
  const live = useStore((s) => s.prices.live);
  const book = useStore((s) => s.prices.book);
  const issue = useStore((s) => s.prices.issue);
  const maxAge = useStore((s) => s.settings.priceMaxAgeHours ?? 24);
  const ai = useStore((s) => s.order.ai);
  const outcome = useStore((s) => s.ai.outcome);
  const server = useStore((s) => s.ai.server);
  const pending = useStore((s) => s.ai.pending);
  const d = useDerived();
  return useMemo(() => {
    const calc = calcDetail(d.res, d.quote);
    const fresh = n > 0 && !busy && STAGE_ORDER.every((id) => stages[id].status === 'pending');
    if (!fresh) return stages.calc.status === 'done' ? { ...stages, calc: { ...stages.calc, detail: calc } } : stages;
    const row = (id: StageId, status: StageStatus, detail: string): Stage => ({ id, label: stages[id].label, status, detail });

    let files = `${n} ${plural(n, 'позиция', 'позиции', 'позиций')}`;
    if (docs) files += `, ${docs} ${plural(docs, 'документ', 'документа', 'документов')}`;

    let prices: Stage;
    if (!loaded) prices = row('prices', 'running', 'Загрузка цен…');
    else if (!live) prices = row('prices', 'skipped', `Цены из снимка от ${ddmm(book.updatedAt)} — статическая версия, обновление недоступно`);
    else {
      // самая старая дата получения среди пар заказа; оценки и устаревшие цены — повод проверить (как пилюля «Цены»)
      let oldest: string | null = null;
      const estimate: string[] = [];
      const old: string[] = [];
      for (const g of d.res.groups) {
        const label = `${g.material.short} ${thick(g.t)}`;
        if (g.chosen.offer.source === 'estimate') estimate.push(label);
        const at = pairFetchedAt(book, g.material.id, g.t);
        if (at && (!oldest || at < oldest)) oldest = at;
        if (g.chosen.offer.source === 'mc' && pairAge(book, g.material.id, g.t) > maxAge) old.push(label);
      }
      const parts = [`Цены mc.ru от ${ddmm(oldest ?? book.updatedAt)}`];
      if (issue) parts.push(issue.reason);
      if (estimate.length) parts.push(`нет нужной толщины на mc.ru, цена оценена: ${estimate.join(', ')}`);
      if (old.length) parts.push(`старше ${maxAge} ч: ${old.join(', ')}`);
      prices = row('prices', 'done', parts.join(' · '));
    }

    let aiRow: Stage;
    if (pending) aiRow = row('ai', 'done', `${readyText(pending.analysis)} — результат ещё не применён`);
    else if (outcome.kind === 'error') aiRow = row('ai', 'error', outcome.message);
    else if (ai) {
      const a = ai.analysis;
      aiRow = row('ai', 'done', `${shortModel(a.model)} · ${dateShort(a.createdAt)}${d.outdated ? ' · устарел: заказ изменился после анализа' : ''}`);
    } else {
      const why =
        outcome.kind === 'skipped'
          ? outcome.reason
          : outcome.kind === 'cancelled'
            ? 'анализ отменён'
            : server && !server.configured
              ? 'ИИ не подключён на сервере'
              : 'анализ не выполнялся';
      aiRow = row('ai', 'skipped', `Без ИИ — ${why}`);
    }

    return { files: row('files', 'done', files), prices, ai: aiRow, calc: row('calc', 'done', calc) };
  }, [stages, busy, n, docs, loaded, live, book, issue, maxAge, ai, outcome, server, pending, d.res, d.quote, d.outdated]);
}

export function StageList({ actions = false, className }: { actions?: boolean; className?: string }): ReactElement {
  const stages = useStageRows();
  return (
    <ol aria-live="polite" aria-label="Этапы расчёта" className={cn('flex flex-col', className)}>
      {STAGE_ORDER.map((id, i) => {
        const st = stages[id];
        const running = st.status === 'running';
        const time = duration(st);
        const Actions = actions ? ACTIONS[id] : undefined;
        const last = i === STAGE_ORDER.length - 1;
        return (
          <li key={id} data-stage={id} data-status={st.status} className="relative grid grid-cols-[1.5rem_minmax(0,1fr)_auto] gap-x-3 pb-4 last:pb-0">
            {/* линия к следующему шагу: пройденный отрезок — зелёный */}
            {!last && (
              <span
                aria-hidden
                className={cn('absolute top-7 bottom-1 left-3 w-px -translate-x-1/2 rounded-full', st.status === 'done' ? 'bg-ok/35' : 'bg-border')}
              />
            )}
            <StageIcon status={st.status} n={i + 1} />
            <div className="min-w-0">
              <div className={cn('leading-6 font-medium', st.status === 'pending' && 'text-muted-foreground')}>
                {running ? <ShimmerText>{st.label}</ShimmerText> : st.label}
                <span className="sr-only">: {STATUS_WORD[st.status]}</span>
              </div>
              <div className="text-[0.8125rem] leading-5 text-muted-foreground">
                <Detail stage={st} />
              </div>
              {Actions && (
                <div className="mt-2">
                  <Actions />
                </div>
              )}
            </div>
            <span className="text-xs leading-6 whitespace-nowrap text-muted-foreground tabular-nums">
              {running && id !== 'ai' && st.startedAt != null ? <LiveTime from={st.startedAt} /> : time}
            </span>
          </li>
        );
      })}
    </ol>
  );
}
