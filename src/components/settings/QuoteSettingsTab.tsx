// «КП и цены»: как часто обновлять цены mc.ru, реквизиты КП (шапка, подпись, срок, условия),
// округление цены за шт, что показывать в КП, и какой ИИ подключён на сервере (только для сведения).
import type { ReactElement } from 'react';
import { cn } from '@/lib/utils.ts';
import { Field, FieldLabel } from '@/components/ui/field.tsx';
import { Switch } from '@/components/ui/switch.tsx';
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group.tsx';
import { Sparkles } from '@/components/common/icons.ts';
import { plural } from '@/format.ts';
import type { PieceRounding, QuoteSettings } from '@/quote.ts';
import { patchSettings, setQuoteSettings } from '@/store/actions.ts';
import { useStore } from '@/store/store.ts';
import { FieldList, FieldRow, NumField, Section, TextField } from './shared.tsx';

const ROUNDING: readonly [PieceRounding, string, string][] = [
  ['kop', 'коп.', 'До копеек'],
  ['rub', '1 ₽', 'До рубля'],
  ['ten', '10 ₽', 'До 10 ₽ (цены от 100 ₽)'],
];

type Flag = 'showMaterial' | 'showNotes' | 'showSketch' | 'amountInWords';
const FLAGS: readonly [Flag, string][] = [
  ['showMaterial', 'Материал и толщина'],
  ['showNotes', 'Примечания'],
  ['showSketch', 'Эскизы деталей'],
  ['amountInWords', 'Сумма прописью'],
];

function AiLine(): ReactElement | null {
  const server = useStore((s) => s.ai.server);
  if (!server) return null; // ещё не спросили сервер
  const on = server.configured && !!server.model;
  return (
    <p className="flex items-start gap-2.5 rounded-lg bg-surface px-3.5 py-2.5 text-[13px] text-muted-foreground">
      <Sparkles aria-hidden className={cn('mt-0.5 size-4 shrink-0', on && 'text-ai')} />
      <span className="min-w-0 wrap-break-word">
        {on ? (
          <>
            ИИ: <span className="font-medium text-foreground">{server.model}</span>
            {server.vision ? ', читает чертежи' : ''}
          </>
        ) : (
          'ИИ не подключён на сервере'
        )}
      </span>
    </p>
  );
}

export function QuoteSettingsTab(): ReactElement {
  const q = useStore((s) => s.quote);
  const maxAge = useStore((s) => s.settings.priceMaxAgeHours ?? 24);
  const set = (patch: Partial<QuoteSettings>) => setQuoteSettings(patch);

  return (
    <div className="flex flex-col gap-8">
      <Section title="Цены mc.ru">
        <FieldList>
          <NumField
            label="Обновлять цены mc.ru старше"
            ariaLabel="Обновлять цены mc.ru старше, ч"
            hint="Перед расчётом заказа более старые цены листа загружаются с mc.ru заново."
            value={maxAge}
            min={1}
            max={8760}
            suffix="ч"
            onChange={(v) => patchSettings({ priceMaxAgeHours: Math.round(v) })}
          />
        </FieldList>
      </Section>

      <Section title="Реквизиты КП" description="Шапка и подпись — в печатном КП, условия — ещё и в тексте для клиента.">
        <div className="surface-card flex flex-col gap-5 p-4">
          <Field>
            <FieldLabel htmlFor="set-q-header">Шапка КП</FieldLabel>
            <TextField
              id="set-q-header"
              multiline
              value={q.header}
              onCommit={(header) => set({ header })}
              placeholder="Компания, телефон, почта — как в начале КП"
              maxLength={1000}
            />
          </Field>
          <Field>
            <FieldLabel htmlFor="set-q-signature">Подпись</FieldLabel>
            <TextField id="set-q-signature" value={q.signature} onCommit={(signature) => set({ signature })} placeholder="Менеджер: …" maxLength={300} />
          </Field>
          <Field>
            <FieldLabel htmlFor="set-q-terms">Условия</FieldLabel>
            <TextField id="set-q-terms" value={q.terms} onCommit={(terms) => set({ terms })} placeholder="Срок изготовления — по согласованию" maxLength={500} />
          </Field>
        </div>
      </Section>

      <Section title="Цены в КП">
        <FieldList>
          <FieldRow labelId="set-q-rounding" label="Цена за шт в КП" hint="Итог КП — сумма строк с округлёнными ценами, поэтому он везде одинаковый.">
            <ToggleGroup
              type="single"
              variant="outline"
              size="sm"
              spacing={0}
              value={q.rounding}
              onValueChange={(v) => v && set({ rounding: v as PieceRounding })}
              aria-labelledby="set-q-rounding"
            >
              {ROUNDING.map(([v, l, title]) => (
                <ToggleGroupItem
                  key={v}
                  value={v}
                  title={title}
                  aria-label={title}
                  className={cn(
                    'px-3 tabular-nums pointer-coarse:h-9',
                    'data-[state=on]:bg-primary data-[state=on]:text-primary-foreground data-[state=on]:hover:bg-primary/90',
                    // у outline-варианта в тёмной теме свой фон (dark:bg-input/20) — без этого выбранный пункт не виден
                    'dark:data-[state=on]:bg-primary dark:data-[state=on]:hover:bg-primary/90',
                  )}
                >
                  {l}
                </ToggleGroupItem>
              ))}
            </ToggleGroup>
          </FieldRow>
          <NumField
            label="Цены действительны"
            ariaLabel="Цены действительны, рабочих дней"
            hint="0 — строку о сроке в КП не писать."
            value={q.validityDays}
            max={365}
            suffix={plural(q.validityDays, 'раб. день', 'раб. дня', 'раб. дней')}
            onChange={(v) => set({ validityDays: Math.round(v) })}
            className="w-32"
          />
        </FieldList>
      </Section>

      <Section title="Показать в КП" description="Эскизы и сумма прописью — только в печатном КП.">
        <FieldList>
          {FLAGS.map(([k, label]) => (
            <Field key={k} orientation="horizontal" className="justify-between px-4 py-3">
              <FieldLabel htmlFor={`set-q-${k}`} className="font-normal">
                {label}
              </FieldLabel>
              <Switch id={`set-q-${k}`} checked={q[k]} onCheckedChange={(on) => set({ [k]: on })} />
            </Field>
          ))}
        </FieldList>
      </Section>

      <AiLine />
    </div>
  );
}
