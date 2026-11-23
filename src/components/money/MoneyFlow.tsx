// Сумма с анимацией смены цифр (NumberFlow) — только там, где число меняется на глазах: итог заказа при смене наценки,
// правках, принятии предложений ИИ. Формат тот же, что везде (clientMoney): «коп.» — с копейками, иначе целые рубли,
// ru-RU, NBSP перед «₽». Диктор читает обычный текст (sr-only), анимированные цифры от него скрыты.
import NumberFlow, { type Format } from '@number-flow/react';
import type { ReactElement } from 'react';
import { cn } from '@/lib/utils.ts';
import { NBSP, rub0, rub2 } from '@/format.ts';

const RUB: Format = { maximumFractionDigits: 0 };
const KOP: Format = { minimumFractionDigits: 2, maximumFractionDigits: 2 };
// быстрее, чем по умолчанию (900 мс): число успевает «докрутиться», пока взгляд переходит к нему
const TRANSFORM = { duration: 550, easing: 'cubic-bezier(0.22, 1, 0.36, 1)' };
const OPACITY = { duration: 280, easing: 'ease-out' };

export function MoneyFlow({ value, kop, className }: { value: number; kop: boolean; className?: string }): ReactElement {
  // как rub0/rub2: целые — Math.round до форматирования; «−0» не показываем
  const shown = kop ? (Math.abs(value) < 0.005 ? 0 : value) : Math.round(value) || 0;
  return (
    <span className={cn('inline-block whitespace-nowrap', className)}>
      <span className="sr-only">{kop ? rub2(value) : rub0(value)}</span>
      <NumberFlow
        aria-hidden
        value={shown}
        locales="ru-RU"
        format={kop ? KOP : RUB}
        suffix={`${NBSP}₽`}
        transformTiming={TRANSFORM}
        spinTiming={TRANSFORM}
        opacityTiming={OPACITY}
      />
    </span>
  );
}
