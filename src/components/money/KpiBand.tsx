// Итог заказа формулой: Себестоимость + Наценка = Цена клиенту │ Выручка (ui-spec §2.6).
// «Цена клиенту» — quote.total: ровно эта сумма в КП, тексте для письма, таблице и CSV — главное число экрана (тёмная плитка).
// Все три суммы — одним форматом (clientMoney: «коп.» — с копейками, иначе целые рубли): Цена − Себестоимость = Выручка и на экране.
// От 1280 px — формулой в строку; уже — «Цена клиенту» первой, себестоимость и выручка рядом, наценка — строкой ниже.
// Внизу — доли затрат и объёмы. Когда блок уходит вверх, его заменяет полоса MoneyStrip; на телефоне внизу — «Скопировать для клиента».
import { useState, type ReactElement, type ReactNode } from 'react';
import { NumberFlowGroup } from '@number-flow/react';
import { Equal, Plus } from 'lucide-react';
import { Skeleton } from '@/components/ui/skeleton.tsx';
import { Spinner } from '@/components/ui/spinner.tsx';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip.tsx';
import { NumInput } from '@/components/common/NumInput.tsx';
import { Info, TriangleAlert } from '@/components/common/icons.ts';
import { cn } from '@/lib/utils.ts';
import { n0, n1, n2, NBSP, pct1, plural, rub2, signedRub } from '@/format.ts';
import { clientMoney, ROUNDING_HINT } from '@/quote.ts';
import { setDelivery, setFilter, setTab } from '@/store/actions.ts';
import { useDerived } from '@/store/derived.tsx';
import { useStore } from '@/store/store.ts';
import { CostSplit } from './CostSplit.tsx';
import { marginLine, MarkupControl } from './MarkupControl.tsx';
import { MobileCopyBar } from './MobileCopyBar.tsx';
import { MoneyFlow } from './MoneyFlow.tsx';
import { MoneyStrip, useStripWatch } from './MoneyStrip.tsx';
import { ScenariosPopover } from './ScenariosPopover.tsx';

/** Подсказка «что это за число»: наведение, фокус или нажатие (на планшете наведения нет; закрывается касанием вне) */
function InfoTip({ label, children }: { label: string; children: ReactNode }): ReactElement {
  const [open, setOpen] = useState(false);
  return (
    <Tooltip open={open} onOpenChange={setOpen}>
      <TooltipTrigger asChild>
        <button
          type="button"
          aria-label={`Пояснение: ${label}`}
          onClick={() => setOpen(true)}
          className="inline-grid size-5 place-items-center rounded-full text-muted-foreground/60 transition-colors hover:text-foreground focus-ring pointer-coarse:size-7"
        >
          <Info aria-hidden className="size-3.5" />
        </button>
      </TooltipTrigger>
      {/* тонкая светлая кромка: тёмная подсказка не сливается с тёмной плиткой «Цены клиенту» */}
      <TooltipContent side="top" align="start" className="block max-w-sm text-pretty leading-relaxed ring-1 ring-background/15">
        {children}
      </TooltipContent>
    </Tooltip>
  );
}

/** Плитка итога: подпись прописными и (i) с пояснением; справа в строке подписи — необязательная метка */
function Tile(props: { label: string; tip: ReactNode; aside?: ReactNode; className?: string; children: ReactNode }): ReactElement {
  return (
    <div className={cn('@container flex min-w-0 flex-col gap-1 rounded-lg p-3 sm:p-3.5', props.className)}>
      <div className="flex min-h-5 items-center gap-1">
        <span className="label-caps">{props.label}</span>
        <InfoTip label={props.label}>{props.tip}</InfoTip>
        {props.aside && <div className="ml-auto flex min-w-0 items-center pl-2">{props.aside}</div>}
      </div>
      {props.children}
    </div>
  );
}

/** Крупная сумма (цифры анимируются при смене); пока цены не загружены — заглушка */
function Amount(props: { loading: boolean; stale: boolean; value: number; kop: boolean; className?: string }): ReactElement {
  if (props.loading) return <Skeleton className="my-1.5 h-8 w-36 max-w-full" />;
  return (
    <div className={cn('numeric-display font-semibold whitespace-nowrap transition-opacity duration-200', props.stale && 'opacity-60', props.className)}>
      <MoneyFlow value={props.value} kop={props.kop} />
    </div>
  );
}

/** Знак формулы между плитками (только в строку, от 1280 px) */
function Op({ children }: { children: ReactNode }): ReactElement {
  return (
    <div aria-hidden className="hidden items-start justify-center pt-13 xl:flex">
      <span className="grid size-6 place-items-center rounded-full bg-surface text-muted-foreground ring-1 ring-foreground/6 [&_svg]:size-3.5">
        {children}
      </span>
    </div>
  );
}

const Sub = ({ children, className }: { children: ReactNode; className?: string }) => (
  <p className={cn('text-xs leading-5 text-muted-foreground tabular-nums', className)}>{children}</p>
);

// размеры сумм: себестоимость и выручка — 20 px на телефоне (8-значная сумма с копейками в полэкрана не обрезается)
const SIDE_NUM = 'text-xl leading-8 sm:text-2xl sm:leading-9 xl:text-[1.75rem]';
const PRICE_NUM = 'text-[2rem] leading-10 sm:text-4xl sm:leading-11 2xl:text-[2.625rem] 2xl:leading-12';

/** «Цена клиенту»: в светлой теме — графитовая плитка (внутри — токены тёмной темы: класс dark),
 *  в тёмной — плитка светлее карточки с тонкой рамкой; мягкий блик из левого верхнего угла */
const PRICE_TILE = cn(
  'dark relative isolate overflow-hidden text-foreground',
  'bg-[oklch(0.245_0.014_265)] bg-[radial-gradient(120%_130%_at_0%_0%,oklch(1_0_0/0.11),transparent_58%)]',
  'shadow-[inset_0_1px_0_0_oklch(1_0_0/0.08),0_10px_24px_-12px_oklch(0.2_0.02_265/0.5),0_2px_5px_-2px_oklch(0.2_0.02_265/0.22)]',
  '[html.dark_&]:bg-[oklch(0.262_0.012_265)] [html.dark_&]:shadow-[inset_0_1px_0_0_oklch(1_0_0/0.07),0_0_0_1px_oklch(1_0_0/0.09),0_14px_30px_-14px_oklch(0_0_0/0.8)]',
);

/** Метка в строке подписи «Цены клиенту» */
const PILL = 'inline-flex h-5 items-center gap-1 rounded-full bg-white/[0.07] px-2 text-[11px] font-medium whitespace-nowrap text-foreground/80 ring-1 ring-white/10';

/** Множитель наценки: 1,5 / 1,333 */
const kText = (m: number) => String(Math.round((1 + m / 100) * 1000) / 1000).replace('.', ',');

export function KpiBand(): ReactElement {
  const d = useDerived();
  const loaded = useStore((s) => s.prices.loaded);
  const delivery = useStore((s) => s.order.delivery);
  const hasAi = useStore((s) => !!s.order.ai);
  const aiRunning = useStore((s) => !!s.ai.run); // анализ идёт в фоне — сумма предварительная
  const q = d.quote;
  const T = d.res.totals;
  const m = q.markupPct;
  const vatK = 1 + q.vatPct / 100;
  const kop = q.settings.rounding === 'kop';
  const money = (v: number) => clientMoney(q, v); // один формат для плиток и подсказок
  const loading = !loaded;
  const stale = d.stale;
  const exact = q.total - q.roundingDiff; // точная цена (без округления цены за шт) тех же строк
  const watch = useStripWatch(); // «Цена клиенту» ушла под шапку — полоса MoneyStrip

  const enabled = d.positions.filter((p) => !p.disabled).length;
  // рулоны — в метрах размотки, листы — штуками в раскрое
  const sheets = d.res.groups.reduce((a, g) => a + (g.chosen.offer.coil ? 0 : g.chosen.sheetsCharged), 0);
  const coilM = d.res.groups.reduce((a, g) => a + (g.chosen.offer.coil ? g.chosen.sheetsCharged : 0), 0);
  const sheetsWord = Number.isInteger(sheets) ? plural(sheets, 'лист', 'листа', 'листов') : 'листа';
  const metal: ReactNode[] = [];
  if (sheets > 0) metal.push(<b key="s">{n1(sheets)}</b>, ` ${sheetsWord}`);
  if (sheets > 0 && coilM > 0) metal.push(' и ');
  if (coilM > 0) metal.push(<b key="c">{n1(coilM)}</b>, `${NBSP}м рулона`);
  if (!metal.length) metal.push(<b key="0">0</b>, ' листов');
  // на телефоне «в деталях» / «в раскрое» — только для диктора (и в подсказке): чипы умещаются в две строки
  const stats = [
    { key: 'pos', node: <><b>{enabled}</b> {plural(enabled, 'позиция', 'позиции', 'позиций')}</> },
    { key: 'pcs', node: <><b>{n0(T.pieces)}</b>{NBSP}шт</> },
    // как kg(): до 10 кг — два знака после запятой
    {
      key: 'kg',
      node: <><b>{T.kg < 10 ? n2(T.kg) : n1(T.kg)}</b>{NBSP}кг<span className="max-sm:sr-only"> в деталях</span></>,
      title: 'Масса металла в деталях',
    },
    { key: 'cut', node: <>рез <b>{n1(T.cutM)}</b>{NBSP}м</>, title: 'Длина реза' },
    { key: 'bends', node: <><b>{n0(T.bends)}</b> {plural(T.bends, 'гиб', 'гиба', 'гибов')}</> },
    {
      key: 'nest',
      node: <>{metal}<span className="max-sm:sr-only"> в раскрое</span></>,
      title: 'Металл в раскрое: листы и метры рулона, за которые платим',
    },
  ];

  const status = aiRunning ? (
    <span className={PILL} title="Идёт анализ ИИ: его правки могут изменить сумму">
      <Spinner aria-hidden role="presentation" className="size-3 text-ai" />
      предварительно
      <span className="sr-only @min-[21rem]:not-sr-only">· идёт анализ ИИ</span>
    </span>
  ) : !hasAi ? (
    <span className={PILL}>без проверки ИИ</span>
  ) : null;

  return (
    <>
      <section aria-label="Итог заказа" className="surface-card overflow-hidden">
        <NumberFlowGroup>
          <div
            className={cn(
              'grid grid-cols-2 gap-x-1 p-1.5 sm:p-2',
              'md:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)_minmax(0,1fr)] md:gap-x-2',
              // наценке — больше места: сегменты и своё поле в одну строку и на 1280 px
              'xl:grid-cols-[minmax(0,0.95fr)_2rem_minmax(0,1.35fr)_2rem_minmax(0,1.25fr)_minmax(0,0.95fr)] xl:gap-x-1',
            )}
          >
            <Tile
              label="Себестоимость"
              className="order-2 xl:order-0"
              tip={
                <>
                  Что мы заплатим цехам и за металл, с НДС {q.vatPct}
                  {NBSP}%: металл по ценам mc.ru, резка и гибка по «Расценкам», доп. работы, доставка. Без НДС — {money(q.cost / vatK)}.
                  {delivery > 0
                    ? ` Доставка входит в себестоимость, наценка начисляется и на неё: клиенту доставка ${money(q.delivery)}.`
                    : ' Доставка входит в себестоимость, наценка начисляется и на неё.'}
                </>
              }
            >
              <Amount loading={loading} stale={stale} value={q.cost} kop={kop} className={SIDE_NUM} />
              <Sub>без{NBSP}НДС {money(q.cost / vatK)}</Sub>
              {/* в одну строку и в полэкрана телефона: поле уже */}
              <label className="mt-1.5 flex items-center gap-2 text-xs text-muted-foreground">
                <span className="whitespace-nowrap">+{NBSP}доставка</span>
                <NumInput
                  value={delivery}
                  onChange={setDelivery}
                  allowEmpty
                  placeholder="0"
                  suffix="₽"
                  aria-label="Доставка, ₽"
                  size="sm"
                  className="w-18 sm:w-24"
                />
              </label>
            </Tile>

            <Op>
              <Plus />
            </Op>

            <Tile
              label="Наценка"
              // уже 1280 px — строкой под суммами: подпись, сегменты, маржа и «Сценарии» в одну линию
              className="order-4 col-span-2 max-xl:mt-1 max-xl:rounded-none max-xl:border-t max-xl:border-border/70 max-xl:pt-3 md:col-span-3 md:flex-row md:flex-wrap md:items-center md:gap-x-5 xl:order-0 xl:col-span-1 xl:flex-col xl:items-stretch xl:gap-x-0"
              tip="Наценка к себестоимости. По умолчанию 50 %. Наценку часто путают с маржой: при наценке 50 % маржа — 33,3 % от цены."
            >
              <MarkupControl className="mt-1 md:mt-0 xl:mt-1" />
              <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 xl:mt-0.5">
                <Sub>{marginLine(m)}</Sub>
                <ScenariosPopover />
              </div>
            </Tile>

            <Op>
              <Equal />
            </Op>

            <Tile
              label="Цена клиенту"
              aside={status}
              className={cn('order-1 col-span-2 md:col-span-1 xl:order-0', PRICE_TILE)}
              tip={
                <>
                  Столько платит клиент, с НДС, — ровно эта сумма будет в КП и в тексте для письма. Себестоимость × {kText(m)} (наценка {n1(m)}
                  {NBSP}%); цена за шт округлена {ROUNDING_HINT[q.settings.rounding]}. Точно — {rub2(exact)} (разница {signedRub(q.roundingDiff, true)}).
                </>
              }
            >
              <div ref={watch}>
                <Amount loading={loading} stale={stale} value={q.total} kop={kop} className={PRICE_NUM} />
              </div>
              {/* двумя строками, как в чеке: плитка по высоте вровень с соседними */}
              <div>
                <Sub>без{NBSP}НДС {rub2(q.total - q.vat)}</Sub>
                <Sub>
                  в т.ч. НДС {q.vatPct}
                  {NBSP}% — {rub2(q.vat)}
                </Sub>
              </div>
              {q.unpriced > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    setFilter('unpriced');
                    setTab('positions');
                  }}
                  className="mt-1.5 inline-flex w-fit items-center gap-1.5 rounded-md bg-warn-soft px-2 py-1 text-left text-xs font-medium text-warn transition-colors hover:bg-warn-soft/70 focus-ring"
                >
                  <TriangleAlert aria-hidden className="size-3.5 shrink-0" />
                  Итог неполный: {q.unpriced} {plural(q.unpriced, 'позиция', 'позиции', 'позиций')} без цены
                </button>
              )}
            </Tile>

            <Tile
              label="Выручка"
              className="order-3 xl:order-0"
              tip={
                <>
                  Сколько заказ приносит нам сверх затрат: цена клиенту − себестоимость = {money(q.total)} − {money(q.cost)} = {money(q.revenue)}. Маржа
                  = выручка ÷ цена клиенту. Клиент платит «Цену клиенту» — {money(q.total)}.
                </>
              }
            >
              <Amount loading={loading} stale={stale} value={q.revenue} kop={kop} className={SIDE_NUM} />
              <Sub>
                без{NBSP}НДС {money(q.revenue / vatK)} · маржа{NBSP}{pct1(q.marginPct)}
              </Sub>
            </Tile>
          </div>
        </NumberFlowGroup>

        <CostSplit
          parts={{ material: T.material, cut: T.cutting, bend: T.bending, extras: T.extras, delivery: T.delivery }}
          total={T.cost}
          loading={loading}
          stats={stats}
          className={cn('border-t border-border/70 px-4 py-3 transition-opacity sm:px-5', stale && 'opacity-60')}
        />
      </section>
      <MoneyStrip />
      <MobileCopyBar />
    </>
  );
}
