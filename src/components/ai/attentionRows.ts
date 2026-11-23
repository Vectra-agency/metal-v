// Строки списка «Требует внимания» в порядке показа (разделы — порядок SECTION_TITLE): одна модель для списка
// и для карточки ИИ (сколько строк скрыто за «Показать ещё»). Одинаковые предложения ИИ для нескольких позиций —
// одной строкой (OfferGroup), «Изменено ИИ» свёрнуто и считается одной строкой.
import { SECTION_TITLE, type Attention, type AttentionItem, type OfferGroup, type SectionId } from '@/attention.ts';

export interface AttentionBlock {
  id: SectionId;
  title: string;
  groups: OfferGroup[];
  items: AttentionItem[];
  folded: boolean; // «Изменено ИИ»: свёрнутый раздел
}

const ORDER = Object.keys(SECTION_TITLE) as SectionId[];

export function attentionBlocks(attention: Attention): AttentionBlock[] {
  const grouped = new Set(attention.offerGroups.flatMap((g) => g.suggestionIds.map((id) => `offer:${id}`)));
  const blocks: AttentionBlock[] = attention.sections
    .filter((s) => s.id !== 'offers')
    .map((s) => ({ id: s.id, title: s.title, groups: [], items: s.items, folded: s.id === 'auto' }));
  const offers = attention.sections.find((s) => s.id === 'offers')?.items.filter((x) => !grouped.has(x.id)) ?? [];
  if (offers.length || attention.offerGroups.length) {
    blocks.push({ id: 'offers', title: SECTION_TITLE.offers, groups: attention.offerGroups, items: offers, folded: false });
  }
  return blocks.sort((a, b) => ORDER.indexOf(a.id) - ORDER.indexOf(b.id));
}

/** Строк в разделе: свёрнутый — одна (его заголовок) */
export const blockRows = (b: AttentionBlock): number => (b.folded ? 1 : b.groups.length + b.items.length);

export const totalRows = (blocks: AttentionBlock[]): number => blocks.reduce((n, b) => n + blockRows(b), 0);
