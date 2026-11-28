// «Проверка DXF» в карточке позиции: ошибки (цена не считается, пока не «Считать как есть»), что поправить для цеха,
// к сведению, самое маленькое отверстие и самая узкая перемычка против толщины, и где это на контуре (кружки).
// Итог проверки — значком справа от заголовка.
import type { ReactElement } from 'react';
import { Button } from '@/components/ui/button.tsx';
import { Info, OctagonAlert, TriangleAlert } from '@/components/common/icons.ts';
import { PartPreview, type PreviewMark } from '@/components/common/PartPreview.tsx';
import { StatusIcon } from '@/components/common/StatusIcon.tsx';
import { canAcceptDxf, type DxfIssue } from '@/core/dxfCheck.ts';
import { n1, NBSP } from '@/format.ts';
import { cn } from '@/lib/utils.ts';
import type { OrderPosition } from '@/order.ts';
import { acceptDxf } from '@/store/actions.ts';
import { CHIP, Section, Stat } from './Section.tsx';

function IssueList({ items, tone }: { items: DxfIssue[]; tone: 'error' | 'warn' | 'info' }): ReactElement {
  const Icon = tone === 'error' ? OctagonAlert : tone === 'warn' ? TriangleAlert : Info;
  return (
    <ul className="space-y-1.5">
      {items.map((x, i) => (
        <li key={i} className="flex items-start gap-2">
          <Icon aria-hidden className={cn('mt-0.5 size-4 shrink-0', tone === 'error' ? 'text-danger' : tone === 'warn' ? 'text-warn' : 'text-muted-foreground')} />
          <span className={tone === 'info' ? 'text-muted-foreground' : undefined}>{x.text}</span>
        </li>
      ))}
    </ul>
  );
}

export function DxfCheckSection({ base, pos }: { base: OrderPosition; pos: OrderPosition }): ReactElement | null {
  const c = base.dxfCheck;
  if (!c) return null; // PDF, деталь без чертежа или DXF, загруженный до проверки
  const errors = c.issues.filter((x) => x.level === 'error');
  const warns = c.issues.filter((x) => x.level === 'warn');
  const infos = c.issues.filter((x) => x.level === 'info');
  const marks: PreviewMark[] = [...errors, ...warns].flatMap((x) => (x.at ?? []).map((at) => ({ at, level: x.level })));
  const t = pos.thickness;
  const holeThin = !!c.minHole && c.minHole.d < t - 1e-6;
  const bridgeThin = !!c.minBridge && c.minBridge.d < t - 1e-6;
  if (holeThin && c.minHole) marks.push({ at: c.minHole.at, level: 'warn' });
  if (bridgeThin && c.minBridge) marks.push({ at: c.minBridge.at, level: 'warn' });
  const clean = !errors.length && !warns.length;
  const canAccept = canAcceptDxf(c); // чертёж листа вместо развёртки «как есть» не считается
  const accepted = !!base.dxfAccepted && canAccept;
  // итог справа от заголовка: значок + слово (не только цвет)
  const verdict = errors.length
    ? accepted
      ? { kind: 'check' as const, text: 'посчитан как есть', tone: 'bg-warn-soft text-warn ring-warn/30' }
      : { kind: 'problem' as const, text: 'ошибка в файле', tone: 'bg-danger-soft text-danger ring-danger/25' }
    : warns.length
      ? { kind: 'check' as const, text: 'есть что поправить', tone: 'bg-warn-soft text-warn ring-warn/30' }
      : { kind: 'ok' as const, text: 'в порядке', tone: 'bg-ok-soft text-ok ring-ok/25' };

  return (
    <Section
      headingId="dxf-h"
      title="Проверка DXF"
      data-sheet-focus="dxf"
      aside={
        <span className={cn(CHIP, 'ring-1 ring-inset', verdict.tone)}>
          <StatusIcon kind={verdict.kind} label={verdict.text} className="[&>svg]:size-3" />
        </span>
      }
    >
      {errors.length > 0 && (
        <div
          className={cn(
            'space-y-2.5 rounded-xl px-3.5 py-3 text-sm ring-1 ring-inset',
            accepted ? 'bg-warn-soft ring-warn/30' : 'bg-danger-soft ring-danger/25',
          )}
        >
          <p className="font-medium">{accepted ? 'Файл с ошибкой — посчитан как есть, проверьте цену' : 'Файл с ошибкой — цена позиции не считается'}</p>
          <IssueList items={errors} tone="error" />
          {canAccept ? (
            <div className="flex flex-wrap items-center gap-x-3 gap-y-2 pt-0.5">
              {accepted ? (
                <Button size="sm" variant="outline" onClick={() => acceptDxf(base.id, false)}>
                  Снова не считать
                </Button>
              ) : (
                <Button size="sm" variant="outline" onClick={() => acceptDxf(base.id)}>
                  Считать как есть
                </Button>
              )}
              <span className="min-w-0 flex-1 basis-56 text-xs text-muted-foreground">Лучше попросить у клиента исправленный файл: цех его тоже не примет.</span>
            </div>
          ) : (
            <p className="text-xs text-muted-foreground">Посчитать такой файл нельзя — попросите у клиента DXF развёртки детали.</p>
          )}
        </div>
      )}

      {warns.length > 0 && (
        <div className="space-y-2 text-sm">
          <p className="label-caps">Цена считается, но для цеха файл стоит поправить</p>
          <IssueList items={warns} tone="warn" />
        </div>
      )}

      {clean && (
        <p className="flex items-start gap-2 text-sm">
          <StatusIcon kind="ok" className="mt-0.5 text-base" />
          Контур замкнут, без самопересечений, 3D, дублей и мусора — файл годится для станка.
        </p>
      )}

      {(c.minHole || c.minBridge) && (
        <dl className="grid grid-cols-[repeat(auto-fit,minmax(11rem,1fr))] gap-2">
          {c.minHole && (
            <Stat label="Самое маленькое отверстие" tone={holeThin ? 'text-warn' : undefined}>
              {n1(c.minHole.d)}
              {NBSP}мм{holeThin ? ` — меньше толщины ${n1(t)}${NBSP}мм` : ''}
            </Stat>
          )}
          {c.minBridge && (
            <Stat label="Самая узкая перемычка" tone={bridgeThin ? 'text-warn' : undefined}>
              {n1(c.minBridge.d)}
              {NBSP}мм{bridgeThin ? ` — уже толщины ${n1(t)}${NBSP}мм` : ''}
            </Stat>
          )}
        </dl>
      )}

      {marks.length > 0 && (
        <figure className="space-y-2">
          <div className="rounded-xl bg-surface p-2 ring-1 ring-foreground/5 ring-inset">
            <PartPreview preview={base.preview} size="large" showIgnored marks={marks} className="bg-transparent" />
          </div>
          <figcaption className="px-0.5 text-xs text-muted-foreground">Кружки — где ошибки и замечания на контуре.</figcaption>
        </figure>
      )}

      {infos.length > 0 && (
        <div className="text-sm">
          <IssueList items={infos} tone="info" />
        </div>
      )}
    </Section>
  );
}
