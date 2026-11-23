// Панель «Отправка» на вкладке «Для клиента»: копирование — главное действие, таблица, печать и CSV — плитками;
// «Перед отправкой» (что ещё не проверено); что показать в КП; округление цены за шт, срок действия и условия.
// Пустая шапка КП — подсказка прямо на листе КП (QuoteDocument), здесь не повторяется.
import { useEffect, useRef, useState, type ReactElement, type ReactNode, type RefObject } from 'react';
import { Table2 } from 'lucide-react';
import { Button } from '@/components/ui/button.tsx';
import { Card } from '@/components/ui/card.tsx';
import { Input } from '@/components/ui/input.tsx';
import { Label } from '@/components/ui/label.tsx';
import { Separator } from '@/components/ui/separator.tsx';
import { Switch } from '@/components/ui/switch.tsx';
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group.tsx';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip.tsx';
import { NumInput } from '@/components/common/NumInput.tsx';
import { Copy, FileSpreadsheet, Printer } from '@/components/common/icons.ts';
import { cn } from '@/lib/utils.ts';
import { plural } from '@/format.ts';
import { ROUNDING_HINT, ROUNDING_LABEL, type PieceRounding, type QuoteSettings } from '@/quote.ts';
import { setQuoteQuestions, setQuoteSettings } from '@/store/actions.ts';
import { copyForClient, downloadClientCsv, printClient } from '@/store/quoteActions.ts';
import { useStore } from '@/store/store.ts';
import { BeforeSend } from './BeforeSend.tsx';

type Flag = 'showMaterial' | 'showNotes' | 'showSketch' | 'amountInWords';
const FLAGS: { key: Flag; label: string }[] = [
  { key: 'showMaterial', label: 'Материал и толщина' },
  { key: 'showNotes', label: 'Примечания' },
  { key: 'showSketch', label: 'Эскизы деталей' },
  { key: 'amountInWords', label: 'Сумма прописью' },
];
const ROUNDINGS: PieceRounding[] = ['kop', 'rub', 'ten'];

/** Сегмент на «дорожке» — как пресеты наценки в полосе итогов: выбранный — белая плашка с тенью */
const SEGMENT = cn(
  'h-7 min-w-11 flex-1 rounded-md px-2.5 text-[13px] font-medium text-muted-foreground tabular-nums pointer-coarse:h-8',
  'hover:bg-foreground/[0.05] hover:text-foreground',
  'data-[state=on]:bg-card data-[state=on]:font-semibold data-[state=on]:text-foreground data-[state=on]:shadow-sm data-[state=on]:ring-1 data-[state=on]:ring-foreground/10 data-[state=on]:hover:bg-card',
  'dark:data-[state=on]:bg-white/12 dark:data-[state=on]:ring-white/10 dark:data-[state=on]:hover:bg-white/12',
);

const HINT_COPY = 'Текст для письма: позиции, цены за шт, суммы и итог — без себестоимости и наценки';

interface SwitchRowProps {
  id: string;
  label: string;
  checked: boolean;
  disabled?: boolean;
  onChange: (v: boolean) => void;
}

function SwitchRow({ id, label, checked, disabled, onChange }: SwitchRowProps) {
  return (
    <div className="flex min-h-8 items-center justify-between gap-3">
      {/* подпись на всю строку — щелчок в любом месте переключает */}
      <Label htmlFor={id} className={cn('min-h-8 flex-1 font-normal', disabled && 'text-muted-foreground')}>
        {label}
      </Label>
      <Switch id={id} checked={checked} disabled={disabled} onCheckedChange={onChange} />
    </div>
  );
}

const Heading = ({ id, children }: { id?: string; children: string }) => (
  <h3 id={id} className="text-sm font-semibold tracking-tight">
    {children}
  </h3>
);

/** Второстепенное действие отправки — плитка: значок и короткая подпись, полное название — в подсказке */
function Tile({ icon, label, name, onClick }: { icon: ReactNode; label: string; name: string; onClick: () => void }): ReactElement {
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <Button
          variant="outline"
          aria-label={name}
          onClick={onClick}
          className="h-auto min-w-0 flex-col gap-1 px-1 pt-2.5 pb-2 text-xs [&_svg:not([class*='size-'])]:size-4"
        >
          {icon}
          <span className="max-w-full truncate">{label}</span>
        </Button>
      </TooltipTrigger>
      <TooltipContent>{name}</TooltipContent>
    </Tooltip>
  );
}

/** Липкая панель ограничена высотой экрана: есть ли ещё содержимое ниже — тогда низ мягко гаснет (видно, что можно прокрутить) */
function useMoreBelow(): [RefObject<HTMLDivElement | null>, boolean] {
  const ref = useRef<HTMLDivElement>(null);
  const [more, setMore] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const update = () => setMore(el.scrollHeight - el.scrollTop - el.clientHeight > 2);
    update();
    el.addEventListener('scroll', update, { passive: true });
    // строки «Перед отправкой» появляются и исчезают — следим и за колонками внутри
    const ro = new ResizeObserver(update);
    ro.observe(el);
    for (const c of el.children) ro.observe(c);
    return () => {
      el.removeEventListener('scroll', update);
      ro.disconnect();
    };
  }, []);
  return [ref, more];
}

export function SendPanel(): ReactElement {
  const [scroller, more] = useMoreBelow();
  const qs = useStore((s) => s.quote);
  const questions = useStore((s) => (s.order.ai?.analysis.questions ?? []).filter((x) => x.trim()).length);
  const withQuestions = useStore((s) => s.ui.quoteQuestions);
  const set = (p: Partial<QuoteSettings>) => setQuoteSettings(p);

  return (
    <Card size="sm" className="gap-0 py-0 xl:max-h-[calc(100dvh-var(--header-h)-var(--strip-h)-4rem)]">
      {/* две колонки на планшете (отправка и проверка | что показать в КП), одна — в боковой панели от 1280 px */}
      <div
        ref={scroller}
        className={cn(
          'flex min-h-0 flex-col gap-4 p-4 md:grid md:grid-cols-2 md:gap-x-8 xl:flex xl:overflow-y-auto',
          more && '[mask-image:linear-gradient(to_bottom,#000_calc(100%-3rem),transparent)]',
        )}
      >
        <div className="flex min-w-0 flex-col gap-4">
          <section aria-labelledby="send-title" className="flex flex-col gap-2.5">
            <Heading id="send-title">Отправка</Heading>
            <Tooltip>
              <TooltipTrigger asChild>
                <Button size="lg" className="h-10 w-full text-[15px]" onClick={() => void copyForClient('text')}>
                  <Copy data-icon="inline-start" />
                  Скопировать для клиента
                </Button>
              </TooltipTrigger>
              <TooltipContent side="bottom">{HINT_COPY}</TooltipContent>
            </Tooltip>
            <div className="grid grid-cols-3 gap-2">
              <Tile icon={<Table2 />} label="Таблицей" name="Скопировать таблицей (для Excel)" onClick={() => void copyForClient('table')} />
              <Tile icon={<Printer />} label="Печать КП" name="Печать КП" onClick={() => printClient()} />
              <Tile icon={<FileSpreadsheet />} label="Excel" name="Excel для клиента (CSV)" onClick={() => downloadClientCsv()} />
            </div>
          </section>

          <Separator />

          <BeforeSend />
        </div>

        <div className="flex min-w-0 flex-col gap-4">
          <Separator className="md:hidden xl:block" />

          <section aria-labelledby="qs-show-title" className="flex flex-col gap-1">
            <Heading id="qs-show-title">Показать в КП</Heading>
            <div className="flex flex-col">
              {FLAGS.map((f) => (
                <SwitchRow key={f.key} id={`qs-${f.key}`} label={f.label} checked={qs[f.key]} onChange={(v) => set({ [f.key]: v })} />
              ))}
              <SwitchRow
                id="qs-questions"
                label={`Вопросы клиенту (${questions})`}
                checked={withQuestions && questions > 0}
                disabled={!questions}
                onChange={setQuoteQuestions}
              />
            </div>
          </section>

          <Separator />

          <section aria-labelledby="qs-params-title" className="flex flex-col gap-3">
            <Heading id="qs-params-title">Параметры КП</Heading>
            <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
              <span className="text-sm">Цена за шт</span>
              <ToggleGroup
                type="single"
                size="sm"
                spacing={0.5}
                value={qs.rounding}
                onValueChange={(v) => v && set({ rounding: v as PieceRounding })}
                aria-label="Округление цены за шт"
                className="w-44 rounded-lg bg-muted p-0.5 ring-1 ring-foreground/5 ring-inset"
              >
                {ROUNDINGS.map((r) => (
                  <ToggleGroupItem key={r} value={r} title={`Округлять ${ROUNDING_HINT[r]}`} className={SEGMENT}>
                    {ROUNDING_LABEL[r]}
                  </ToggleGroupItem>
                ))}
              </ToggleGroup>
            </div>
            <div className="flex flex-col gap-1">
              <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
                <span className="text-sm">Цены действительны</span>
                <span className="flex items-center gap-2 text-sm">
                  <NumInput
                    value={qs.validityDays}
                    onChange={(v) => set({ validityDays: Math.round(v) })}
                    max={365}
                    aria-label="Цены действительны, рабочих дней"
                    className="w-14"
                  />
                  <span className="w-[4.75rem] text-muted-foreground">{plural(qs.validityDays, 'раб. день', 'раб. дня', 'раб. дней')}</span>
                </span>
              </div>
              {qs.validityDays === 0 && <span className="text-xs text-muted-foreground">0 — срок в КП не указывается</span>}
            </div>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="qs-terms" className="font-normal">
                Условия
              </Label>
              <Input id="qs-terms" value={qs.terms} placeholder="Срок изготовления — по согласованию" onChange={(e) => set({ terms: e.target.value })} />
            </div>
          </section>
        </div>
      </div>
    </Card>
  );
}
