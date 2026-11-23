// Телефон: «Скопировать для клиента» во всю ширину внизу экрана (всегда под рукой); матовая подложка, отступ под «чёлку» снизу.
import type { ReactElement } from 'react';
import { CopyButton } from '@/components/quote/CopyButton.tsx';

export function MobileCopyBar(): ReactElement {
  return (
    <div className="fixed inset-x-0 bottom-0 z-40 border-t border-border/70 bg-background/85 px-4 pt-2.5 pb-[max(0.625rem,env(safe-area-inset-bottom))] shadow-[0_-10px_24px_-16px_oklch(0.2_0.02_265/0.25)] backdrop-blur-xl backdrop-saturate-150 sm:hidden">
      <CopyButton compact="full" className="w-full [&_button]:h-11 [&_button]:text-[15px] [&>button:last-child]:w-11" />
    </div>
  );
}
