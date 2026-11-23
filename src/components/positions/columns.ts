// Колонки таблицы позиций: что можно скрыть («Колонки»), ширины столбцов (table-fixed + colgroup).
import type { LucideIcon } from 'lucide-react';
import { ChartBarStacked, ChartPie, Coins, FoldVertical, ImageIcon, Ruler } from 'lucide-react';
import type { ColumnId } from '@/store/types.ts';

/** Пункты меню «Колонки» — в порядке показа */
export const COLUMN_LABEL: readonly { id: ColumnId; label: string; icon: LucideIcon }[] = [
  { id: 'thumb', label: 'Эскиз', icon: ImageIcon },
  { id: 'geometry', label: 'Габарит, масса, рез', icon: Ruler },
  { id: 'bends', label: 'Гибы', icon: FoldVertical },
  { id: 'breakdown', label: 'Металл, резка, гибка, доп. на 1 шт', icon: ChartBarStacked },
  { id: 'cost', label: 'Себестоимость за шт', icon: Coins },
  { id: 'share', label: 'Доля в заказе', icon: ChartPie },
];

/** Столбцы таблицы (физические) */
export type ColKey = 'select' | 'status' | 'name' | 'material' | 'qty' | 'bends' | 'geometry' | 'metal' | 'cut' | 'bend' | 'extras' | 'cost' | 'price' | 'sum' | 'menu';

/** Ширины, px: обычная раскладка, узкая (показана разбивка на 1 шт) и компактная (экран 1024–1279 px — таблица
 *  со столбцами по умолчанию помещается без прокрутки вбок). «Деталь» — без ширины: забирает остаток строки, здесь —
 *  её минимум (таблица уже контейнера → прокрутка вбок внутри контейнера). Поля в строке тихие (без рамки);
 *  материал и длина гиба тянутся на остаток своего столбца, толщина (76) и число гибов (28) — постоянной ширины.
 *  «Кол-во»: чип предложения ИИ («✦ 6 шт? ×») помещается целиком. «Цена/шт»: значок сортировки — в строке
 *  подписи, «с наценкой 100 %» под ней помещается целиком */
const WIDTH: Record<ColKey, [number, number, number]> = {
  select: [32, 32, 32],
  status: [40, 40, 40],
  name: [200, 200, 148],
  material: [196, 196, 188],
  qty: [88, 88, 88],
  bends: [128, 128, 124],
  geometry: [148, 132, 132],
  metal: [72, 72, 72],
  cut: [72, 72, 72],
  bend: [72, 72, 72],
  extras: [72, 72, 72],
  cost: [92, 92, 88],
  price: [112, 112, 104],
  sum: [108, 104, 100],
  menu: [36, 36, 32],
};

/** Видимые столбцы по выбранным колонкам */
export function visibleCols(columns: Record<ColumnId, boolean>): ColKey[] {
  const out: ColKey[] = ['select', 'status', 'name', 'material', 'qty'];
  if (columns.bends) out.push('bends');
  if (columns.geometry) out.push('geometry');
  if (columns.breakdown) out.push('metal', 'cut', 'bend', 'extras');
  if (columns.cost) out.push('cost');
  out.push('price', 'sum', 'menu');
  return out;
}

/** compact — экран 1024–1279 px */
export function colWidth(c: ColKey, columns: Record<ColumnId, boolean>, compact = false): number {
  return WIDTH[c][compact ? 2 : columns.breakdown ? 1 : 0];
}

/** Левые отступы закреплённых столбцов: выбор, проверка, деталь */
export const STICKY_LEFT = { select: 0, status: 32, name: 72 } as const;
