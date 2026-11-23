// Подпись «откуда значение» у поля карточки: имя файла, штамп PDF, заявка, ИИ, вручную, по умолчанию — тихий чип
// со значком; цвет только у смысловых источников: ИИ (фиолетовый) и «по умолчанию» (не найдено в файлах, жёлтый).
import type { ReactElement } from 'react';
import { CircleHelp, Sparkles } from '@/components/common/icons.ts';
import { FileText, MessageSquareText, PencilLine, Stamp, type LucideIcon } from 'lucide-react';
import { cn } from '@/lib/utils.ts';
import { ORIGIN_LABEL, type Origin } from '@/provenance.ts';
import { CHIP } from './Section.tsx';

const ICON: Record<Origin, LucideIcon> = {
  file: FileText,
  stamp: Stamp,
  request: MessageSquareText,
  ai: Sparkles,
  manual: PencilLine,
  default: CircleHelp,
};

export function ProvenanceTag({ origin, className }: { origin: Origin; className?: string }): ReactElement {
  const Icon = ICON[origin];
  return (
    <span
      title={`Откуда значение: ${ORIGIN_LABEL[origin]}`}
      className={cn(
        CHIP,
        origin === 'ai' ? 'bg-ai-soft text-ai' : origin === 'default' ? 'bg-guessed-soft text-guessed' : 'bg-muted text-muted-foreground',
        className,
      )}
    >
      <Icon aria-hidden />
      <span className="sr-only">Откуда значение: </span>
      {ORIGIN_LABEL[origin]}
    </span>
  );
}
