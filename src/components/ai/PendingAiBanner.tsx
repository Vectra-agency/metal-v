// Поздний результат анализа ИИ (заказ правили во время анализа или КП уже ушло клиенту): числа не меняются,
// пока менеджер не решит — «Применить рекомендуемые (N) · Δ», «Посмотреть» (всё новое ждёт решения) или ✕.
import type { ReactElement } from 'react';
import { isApplicable } from '@/ai/apply.ts';
import { plural, signedRub } from '@/format.ts';
import { Button } from '@/components/ui/button.tsx';
import { X } from '@/components/common/icons.ts';
import { applyPendingAi, dismissPendingAi, reviewPendingAi } from '@/store/pipelineActions.ts';
import { useStore } from '@/store/store.ts';
import { AiTile } from './AiMark.tsx';
import { usePendingSummary } from './useSuggestionDelta.ts';

export function PendingAiBanner(): ReactElement | null {
  const p = useStore((s) => s.ai.pending);
  const { n, delta } = usePendingSummary(p);
  if (!p) return null;
  const reviews = p.analysis.positions;
  const P = reviews.filter((r) => r.status === 'problem').length;
  const C = reviews.filter((r) => r.status === 'check').length;
  const S = reviews.reduce((a, r) => a + r.suggestions.filter(isApplicable).length, 0);
  return (
    <div role="status" className="animate-fade-up flex flex-wrap items-center gap-x-4 gap-y-3 rounded-xl bg-ai-soft/60 p-3 ring-1 ring-ai/20 ring-inset">
      <div className="flex min-w-0 flex-1 basis-72 items-center gap-3">
        <AiTile className="bg-card shadow-xs" />
        <div className="min-w-0">
          <div className="text-sm font-semibold">Анализ ИИ готов</div>
          <div className="text-[13px] text-muted-foreground tabular-nums">
            {P} {plural(P, 'проблема', 'проблемы', 'проблем')}, {C} {plural(C, 'замечание', 'замечания', 'замечаний')}, {S}{' '}
            {plural(S, 'предложение', 'предложения', 'предложений')} — расчёт не изменится, пока вы не решите
          </div>
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        {/* применять нечего — основная кнопка «Посмотреть» */}
        {n > 0 && (
          <Button size="sm" onClick={applyPendingAi} className="tabular-nums">
            Применить рекомендуемые ({n})
            {delta != null && Math.abs(delta) >= 0.005 && <span className="font-normal opacity-75">· {signedRub(delta)}</span>}
          </Button>
        )}
        <Button size="sm" variant={n > 0 ? 'outline' : 'default'} onClick={reviewPendingAi}>
          Посмотреть
        </Button>
        <Button size="icon-sm" variant="ghost" aria-label="Не применять анализ" title="Не применять анализ" className="text-muted-foreground" onClick={dismissPendingAi}>
          <X aria-hidden />
        </Button>
      </div>
    </div>
  );
}
