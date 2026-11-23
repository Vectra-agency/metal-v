// Мини-значки у позиции («DXF + PDF ✓ масса», «новая», «исключена», «скан», «⚠ 2»): одна высота, скругление и кегль,
// чтобы вторая строка читалась ровным рядом. Цвет — только смысловой (ok / warn / danger), остальное — нейтральное.
export const CHIP = 'inline-flex h-4 shrink-0 items-center gap-0.5 rounded-[5px] px-1 text-[11px] leading-none font-medium whitespace-nowrap';

/** Нейтральный мини-значок */
export const CHIP_MUTED = `${CHIP} bg-muted text-muted-foreground`;
