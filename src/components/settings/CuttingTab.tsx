// «Резка»: прайс на лазерную резку — ₽ за погонный метр реза по толщине и колонке материала, плюс ₽ за врезку.
// Толщина без своей строки считается по ближайшей большей строке; пустая ячейка — такой резки в прайсе нет.
import { useRef, type ReactElement } from 'react';
import { toast } from 'sonner';
import { cn } from '@/lib/utils.ts';
import { Button } from '@/components/ui/button.tsx';
import { TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table.tsx';
import { FileSpreadsheet } from '@/components/common/icons.ts';
import { NumInput } from '@/components/common/NumInput.tsx';
import { parseCutPriceCsv, piercesFor } from '@/core/cutPrice.ts';
import { CUT_GROUPS, type CutRow } from '@/core/pricing.ts';
import { n1 } from '@/format.ts';
import { patchSettings } from '@/store/actions.ts';
import { getState, useStore } from '@/store/store.ts';
import { undoToast } from '@/store/undo.ts';
import {
  AddRow,
  KEY,
  MAX_ROWS,
  patchRow,
  Points,
  RateTable,
  removeRow,
  ROW,
  RowDelete,
  rowKey,
  Section,
  sortRows,
  STICKY_TD,
  STICKY_TH,
  TD,
  TDN,
  TH,
  THEAD,
  useRowFocus,
} from './shared.tsx';

const CSV_COLUMNS = 'толщина, сталь чёрная, нерж., алюминий, медь/латунь (и «врезка», если есть)';

/** Подпись строки как в прайсе: первая — «до 0,5», дальше «0,6–1», «2»… */
function rowLabel(rows: readonly CutRow[], i: number): string {
  const prev = rows[i - 1];
  if (!prev) return `до ${n1(rows[i].t)}`;
  return rows[i].t - prev.t > 1 + 1e-9 ? `${n1(prev.t)}–${n1(rows[i].t)}` : n1(rows[i].t);
}

export function CuttingTab(): ReactElement {
  const rows = useStore((s) => s.settings.cutting);
  const focus = useRowFocus();
  const file = useRef<HTMLInputElement>(null);
  const set = (cutting: CutRow[]) => patchSettings({ cutting });
  // новая толщина — строка встаёт на своё место
  const edit = (i: number, patch: Partial<CutRow>) => set(patch.t == null ? patchRow(rows, i, patch) : sortRows(patchRow(rows, i, patch), (r) => r.t));

  const add = () => {
    const last = rows.at(-1);
    set([
      ...rows,
      { t: (last?.t ?? 0) + 1, steel: last?.steel ?? null, stainless: last?.stainless ?? null, aluminum: last?.aluminum ?? null, copper: last?.copper ?? null, pierce: last?.pierce ?? null },
    ]);
    focus.afterAdd('set-cut-t', rows.length);
  };
  const del = (i: number) => {
    set(removeRow(rows, i));
    focus.afterDelete(i);
  };

  const importCsv = async (f: File) => {
    try {
      const parsed = parseCutPriceCsv(await f.text());
      const prev = getState().settings.cutting;
      // в прайсе нет колонки «врезка» — врезки остаются прежними (по толщине)
      const next = parsed.pierce ? parsed.rows : parsed.rows.map((r) => ({ ...r, pierce: piercesFor(prev, r.t) }));
      set(next);
      undoToast({ message: `Прайс резки загружен: ${next.length} строк из «${f.name}»${parsed.pierce ? '' : ', врезки — прежние'}`, undo: () => set(prev) });
    } catch (e) {
      toast.error(`Не удалось прочитать прайс: ${(e as Error).message}`);
    }
  };

  return (
    <Section
      title="Прайс на лазерную резку"
      description="₽ за погонный метр реза — по толщине и материалу, и ₽ за врезку. Пустая ячейка — такой резки в прайсе нет."
      details={
        <Points>
          <li>
            <b>Врезка</b> — каждый контур детали (наружный и отверстия) режется с отдельного входа луча.
          </li>
          <li>Толщина без своей строки считается по ближайшей большей (1,2 мм — по строке «1,5 мм»).</li>
          <li>Пустая ячейка — такой резки в прайсе нет: позиция получит предупреждение.</li>
          <li>Колонка материала и коэффициент к прайсу (09Г2С — ×1,15) — на вкладке «Материалы».</li>
          <li>Врезки и строка 20 мм подобраны по счёту «Лазерной резки СПб» — правьте под своего подрядчика.</li>
          <li>
            <b>Прайс из CSV</b> — колонки: {CSV_COLUMNS}.
          </li>
        </Points>
      }
      actions={
        <>
          <Button type="button" variant="outline" size="sm" onClick={() => file.current?.click()} title={`Колонки: ${CSV_COLUMNS}`} className="pointer-coarse:h-9">
            <FileSpreadsheet data-icon="inline-start" />
            Загрузить прайс из CSV…
          </Button>
          <input
            ref={file}
            type="file"
            accept=".csv,text/csv"
            hidden
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) void importCsv(f);
              e.target.value = '';
            }}
          />
        </>
      }
    >
      <div ref={focus.ref}>
        <RateTable
          minWidth={660}
          footer={
            <AddRow onClick={add} disabled={rows.length >= MAX_ROWS}>
              Добавить толщину
            </AddRow>
          }
        >
          <TableHeader className={THEAD}>
            {/* «₽ за метр реза» — над колонками материалов: единица одна на всю группу, а не в каждой ячейке */}
            <TableRow className="hover:bg-transparent">
              <TableHead rowSpan={2} className={cn(TH, STICKY_TH, 'align-bottom max-md:bg-surface')}>
                Толщина до, мм
              </TableHead>
              <TableHead colSpan={CUT_GROUPS.length} className="h-7 px-3 pt-1.5 text-center text-[11px] font-medium text-muted-foreground">
                ₽ за метр реза
              </TableHead>
              <TableHead rowSpan={2} className={cn(TH, 'text-right align-bottom')} title="₽ за каждую врезку (контур детали), для всех материалов">
                Врезка, ₽
              </TableHead>
              <TableHead rowSpan={2} className="w-10 px-1">
                <span className="sr-only">Удалить</span>
              </TableHead>
            </TableRow>
            <TableRow className="hover:bg-transparent">
              {CUT_GROUPS.map((g) => (
                <TableHead key={g.key} className={cn(TH, 'h-8 text-right')}>
                  {g.label}
                </TableHead>
              ))}
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.map((r, i) => (
              <TableRow key={rowKey(r)} className={ROW}>
                <TableCell className={cn(TD, STICKY_TD)}>
                  <div className="flex items-center gap-1.5">
                    <NumInput
                      size="sm"
                      quiet
                      value={r.t}
                      min={0.1}
                      max={100}
                      onChange={(t) => edit(i, { t })}
                      aria-label={`Толщина до, мм, строка ${i + 1}`}
                      navCol="set-cut-t"
                      navRow={i}
                      className={cn('w-12', KEY)}
                    />
                    <span className="text-xs whitespace-nowrap text-muted-foreground">{rowLabel(rows, i)} мм</span>
                  </div>
                </TableCell>
                {CUT_GROUPS.map((g) => (
                  <TableCell key={g.key} className={TDN}>
                    <NumInput
                      size="sm"
                      quiet
                      value={r[g.key] ?? 0}
                      allowEmpty
                      placeholder="—"
                      onChange={(v) => edit(i, { [g.key]: v > 0 ? v : null } as Partial<CutRow>)}
                      aria-label={`${g.label}, ₽ за метр реза, до ${n1(r.t)} мм`}
                      navCol={`set-cut-${g.key}`}
                      navRow={i}
                      className="w-20"
                    />
                  </TableCell>
                ))}
                <TableCell className={TDN}>
                  <NumInput
                    size="sm"
                    quiet
                    value={r.pierce ?? 0}
                    allowEmpty
                    placeholder="—"
                    onChange={(v) => edit(i, { pierce: v > 0 ? v : null })}
                    aria-label={`₽ за врезку, до ${n1(r.t)} мм`}
                    navCol="set-cut-pierce"
                    navRow={i}
                    className="w-16"
                  />
                </TableCell>
                <TableCell className="w-10 px-1 py-1 text-right">
                  <RowDelete onClick={() => del(i)} disabled={rows.length <= 1} />
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </RateTable>
      </div>
    </Section>
  );
}
