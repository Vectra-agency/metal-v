// Источник цены металла — один вид на вкладках «Цены mc.ru» и «Металл и раскрой»: mc.ru (зелёная галочка),
// оценка (нужной толщины нет на mc.ru — жёлто-оранжевая плашка), вручную (своя цена ₽/кг).
import type { ReactElement } from 'react';
import { Badge } from '@/components/ui/badge.tsx';
import { CircleCheck, ExternalLink, Pencil, TriangleAlert } from '@/components/common/icons.ts';
import { cn } from '@/lib/utils.ts';
import type { SheetOffer } from '@/core/pricing.ts';

export function SourceBadge({ source, className }: { source: SheetOffer['source']; className?: string }): ReactElement {
  if (source === 'mc') {
    return (
      <Badge variant="outline" className={className}>
        <CircleCheck aria-hidden className="text-ok" />
        mc.ru
      </Badge>
    );
  }
  if (source === 'estimate') {
    return (
      <Badge variant="outline" className={cn('border-warn/40 bg-warn-soft text-warn', className)}>
        <TriangleAlert aria-hidden />
        оценка
      </Badge>
    );
  }
  return (
    <Badge variant="secondary" className={cn('text-muted-foreground', className)}>
      <Pencil aria-hidden />
      вручную
    </Badge>
  );
}

/** Строка источника под ценой группы: mc.ru — пояснение ссылкой на раздел mc.ru, оценка и вручную — значок и пояснение */
export function OfferSource({ offer, href }: { offer: SheetOffer; href: string }): ReactElement {
  return (
    <span className="inline-flex max-w-full flex-wrap items-center gap-x-1.5 gap-y-1">
      <SourceBadge source={offer.source} />
      {offer.source === 'mc' ? (
        <a href={href} target="_blank" rel="noreferrer" className="inline-flex min-w-0 items-center gap-1 rounded-sm underline-offset-2 hover:text-foreground hover:underline focus-ring">
          <span className="min-w-0">{offer.note}</span>
          <ExternalLink aria-hidden className="size-3 shrink-0" />
          <span className="sr-only">(откроется mc.ru)</span>
        </a>
      ) : (
        <span>{offer.note}</span>
      )}
    </span>
  );
}
