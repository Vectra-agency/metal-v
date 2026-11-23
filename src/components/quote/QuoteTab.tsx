// Вкладка «Для клиента»: КП как будет напечатано (белый лист А4 и в тёмной теме) + панель отправки и «Перед отправкой».
import type { ReactElement } from 'react';
import { FileText } from 'lucide-react';
import { Kbd, KbdGroup } from '@/components/ui/kbd.tsx';
import { MOD } from '@/components/shell/useShortcuts.ts';
import { QuoteDocument } from './QuoteDocument.tsx';
import { SendPanel } from './SendPanel.tsx';

export function QuoteTab(): ReactElement {
  return (
    <div className="grid animate-fade-up items-start gap-6 xl:grid-cols-[minmax(0,1fr)_22.5rem]">
      <section aria-label="Предпросмотр КП" className="flex min-w-0 flex-col gap-3">
        <div className="mx-auto flex w-full max-w-[210mm] items-center justify-between gap-3 text-xs text-muted-foreground">
          <span className="inline-flex items-center gap-1.5">
            <FileText aria-hidden className="size-3.5" />
            КП — как будет напечатано
          </span>
          <span className="inline-flex items-center gap-1.5 max-sm:hidden">
            А4 · печать
            <KbdGroup>
              <Kbd>{MOD}</Kbd>
              <Kbd>P</Kbd>
            </KbdGroup>
          </span>
        </div>
        {/* лист А4 1:1, поля как в печати (15 × 12 мм); уже листа — прокрутка вбок, а не сжатая таблица */}
        <div className="-mx-4 overflow-x-auto px-4 pt-0.5 pb-8 sm:mx-0 sm:px-0">
          <div className="mx-auto aspect-[210/297] w-full max-w-[210mm] min-w-[692px] rounded-[3px] bg-white px-[12mm] py-[15mm] text-neutral-900 shadow-lg ring-1 ring-black/[0.07] dark:ring-white/10">
            <QuoteDocument variant="screen" />
          </div>
        </div>
      </section>
      {/* липнет под полосой вкладок: шапка + полоса итогов + вкладки (44 px) + 4 px; верх — вровень с листом КП (под подписью) */}
      <div className="max-xl:order-first xl:sticky xl:top-[calc(var(--header-h)+var(--strip-h)+3rem)] xl:mt-8">
        <SendPanel />
      </div>
    </div>
  );
}
