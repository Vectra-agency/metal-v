// «Материалы»: множители к резке и гибке, как цех списывает лист (по раскрою / целыми листами / по габариту).
import type { ReactElement } from 'react';
import { cn } from '@/lib/utils.ts';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select.tsx';
import { TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table.tsx';
import { QUIET_CHEVRON_CHILD, QUIET_CLASS } from '@/components/common/guessed.tsx';
import { NumInput } from '@/components/common/NumInput.tsx';
import { MATERIALS, type Material, type SheetPolicy } from '@/core/materials.ts';
import { CUT_GROUPS } from '@/core/pricing.ts';
import { n0 } from '@/format.ts';
import { useMediaQuery } from '@/hooks/useMediaQuery.ts';
import { patchSettings, setPolicy } from '@/store/actions.ts';
import { useStore } from '@/store/store.ts';
import { RateTable, ROW, Section, TD, TDN, TH, THEAD } from './shared.tsx';

const POLICY: readonly [SheetPolicy, string][] = [
  ['length', 'по раскрою'],
  ['whole', 'целыми листами'],
  ['bbox', 'по габариту + отход'],
];

// как цех берёт деньги за металл — пояснение к выбору «Списание металла»
const POLICY_HELP: readonly [string, string][] = [
  ['По раскрою', 'Полные листы плюс занятая часть последнего — остаток остаётся у цеха.'],
  ['Целыми листами', 'Каждый начатый лист оплачивается полностью (нержавейка, алюминий).'],
  ['По габариту', 'Масса габаритных заготовок плюс процент отхода, без раскладки.'],
];

function PolicySelect({ mt, value, className }: { mt: Material; value: SheetPolicy; className?: string }): ReactElement {
  return (
    <Select value={value} onValueChange={(v) => setPolicy(mt.id, v as SheetPolicy)}>
      <SelectTrigger
        size="sm"
        aria-label={`Списание металла: ${mt.label}`}
        className={cn('text-[13px] pointer-coarse:data-[size=sm]:h-9', QUIET_CLASS, QUIET_CHEVRON_CHILD, className)}
      >
        <SelectValue />
      </SelectTrigger>
      <SelectContent position="popper" align="start">
        {POLICY.map(([v, l]) => (
          <SelectItem key={v} value={v}>
            {l}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

export function MaterialsTab(): ReactElement {
  const matK = useStore((s) => s.settings.matK);
  const policy = useStore((s) => s.settings.policy);
  // узкий экран: списание — под названием материала, чтобы таблица не уезжала вбок
  const wide = useMediaQuery('(min-width: 640px)');
  const setK = (id: string, patch: { cutK?: number; bendK?: number }) => patchSettings({ matK: { ...matK, [id]: { ...matK[id], ...patch } } });

  return (
    <div className="flex flex-col gap-8">
      <Section title="Коэффициенты и списание" description="Для каждого материала: множители к прайсу резки и к цене гиба и как цех списывает металл.">
        <RateTable>
          <TableHeader className={THEAD}>
            <TableRow className="hover:bg-transparent">
              <TableHead className={TH}>Материал</TableHead>
              <TableHead className={`${TH} text-right`} title="Множитель к цене резки и врезок по прайсу (колонка прайса — под названием материала)">
                k резки
              </TableHead>
              <TableHead className={`${TH} text-right`} title="Множитель к цене гиба">
                k гибки
              </TableHead>
              {wide && <TableHead className={TH}>Списание металла</TableHead>}
            </TableRow>
          </TableHeader>
          <TableBody>
            {MATERIALS.map((mt, i) => (
              <TableRow key={mt.id} className={ROW}>
                <TableCell className="px-3 py-2 whitespace-normal">
                  <div className="font-medium">{mt.label}</div>
                  <div className="text-xs text-muted-foreground tabular-nums">
                    {n0(mt.density)} кг/м³ · резка: {CUT_GROUPS.find((g) => g.key === mt.cutGroup)?.label.toLowerCase()}
                  </div>
                  {!wide && <PolicySelect mt={mt} value={policy[mt.id] ?? mt.policy} className="mt-2 w-full" />}
                </TableCell>
                <TableCell className={TDN}>
                  <NumInput
                    size="sm"
                    quiet
                    value={matK[mt.id]?.cutK ?? mt.cutK}
                    onChange={(cutK) => setK(mt.id, { cutK })}
                    aria-label={`Коэффициент к прайсу резки: ${mt.label}`}
                    title="Множитель к цене резки и врезок по прайсу"
                    navCol="set-mat-cutK"
                    navRow={i}
                    className="w-16"
                  />
                </TableCell>
                <TableCell className={TDN}>
                  <NumInput
                    size="sm"
                    quiet
                    value={matK[mt.id]?.bendK ?? mt.bendK}
                    onChange={(bendK) => setK(mt.id, { bendK })}
                    aria-label={`k гибки (множитель к цене гиба): ${mt.label}`}
                    navCol="set-mat-bendK"
                    navRow={i}
                    className="w-16"
                  />
                </TableCell>
                {wide && (
                  <TableCell className={TD}>
                    <PolicySelect mt={mt} value={policy[mt.id] ?? mt.policy} className="w-44" />
                  </TableCell>
                )}
              </TableRow>
            ))}
          </TableBody>
        </RateTable>
      </Section>

      <Section title="Списание металла" description="Как цех берёт деньги за лист — выбирается для каждого материала в таблице.">
        <dl className="grid gap-2 sm:grid-cols-3">
          {POLICY_HELP.map(([term, text]) => (
            <div key={term} className="rounded-lg bg-surface px-3.5 py-3">
              <dt className="text-[13px] font-medium">{term}</dt>
              <dd className="mt-0.5 text-xs leading-normal text-pretty text-muted-foreground">{text}</dd>
            </div>
          ))}
        </dl>
      </Section>
    </div>
  );
}
