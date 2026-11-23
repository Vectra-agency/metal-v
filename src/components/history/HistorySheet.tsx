// Панель «История заказов»: все сохранённые заказы (общие для всех, кто вошёл), счёт цеха к любому из них,
// открыть заказ снова, удалить; «Сверка со счетами» — насколько текущие расценки сходятся с фактом по всем
// внесённым счетам. Вкладки — OrdersTab.tsx и CheckTab.tsx.
import { useRef, type ReactElement } from 'react';
import { Download, Upload } from 'lucide-react';
import { Button } from '@/components/ui/button.tsx';
import { Sheet, SheetContent, SheetDescription, SheetFooter, SheetHeader, SheetTitle } from '@/components/ui/sheet.tsx';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs.tsx';
import { isEditable } from '@/components/common/dom.ts';
import { closeSheet, openSheet } from '@/store/actions.ts';
import { downloadHistory, importHistoryFile } from '@/store/historyActions.ts';
import { useStore } from '@/store/store.ts';
import type { HistoryTab } from '@/store/types.ts';
import { CheckTab } from './CheckTab.tsx';
import { OrdersTab, SEARCH_ID } from './OrdersTab.tsx';

export function HistorySheet(): ReactElement | null {
  const sheet = useStore((s) => s.ui.sheet);
  const open = sheet?.kind === 'history';
  const tab: HistoryTab = (open && sheet.tab) || 'orders';
  const opener = useRef<HTMLElement | null>(null);
  const titleRef = useRef<HTMLHeadingElement>(null);
  return (
    <Sheet open={open} onOpenChange={(o) => !o && closeSheet()}>
      <SheetContent
        side="right"
        className="gap-0 outline-none data-[side=right]:w-full data-[side=right]:sm:max-w-[820px]"
        onEscapeKeyDown={(e) => {
          const t = e.target;
          // пустой поиск Esc не держит — панель закрывается сразу (в поиске с текстом Esc сначала очищает его)
          if (t instanceof HTMLInputElement && t.id === SEARCH_ID && !t.value) return;
          if (isEditable(t)) e.preventDefault();
        }}
        onOpenAutoFocus={(e) => {
          e.preventDefault();
          opener.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
          // историю открывают, чтобы найти заказ: на компьютере — сразу в поиск; на телефоне — без клавиатуры на пол-экрана
          const search = tab === 'orders' && window.matchMedia('(pointer: fine)').matches ? document.getElementById(SEARCH_ID) : null;
          (search ?? titleRef.current)?.focus();
        }}
        onCloseAutoFocus={(e) => {
          e.preventDefault();
          if (opener.current?.isConnected) opener.current.focus({ preventScroll: true });
          opener.current = null;
        }}
      >
        <SheetHeader className="gap-1 px-5 pt-5 pb-4 pr-14">
          <SheetTitle ref={titleRef} tabIndex={-1} className="text-lg font-semibold outline-none">
            История заказов
          </SheetTitle>
          <SheetDescription className="text-pretty">
            Общая для всех, кто входит на сайт. Счёт цеха к заказу — факт: по нему видно, насколько точен расчёт, а та же деталь в новом заказе покажет
            прошлую цену.
          </SheetDescription>
        </SheetHeader>
        <Tabs value={tab} onValueChange={(v) => openSheet({ kind: 'history', tab: v as HistoryTab })} className="min-h-0 flex-1 gap-0">
          <div className="border-b px-5">
            <TabsList variant="line" aria-label="Разделы истории" className="gap-5 group-data-horizontal/tabs:h-10 pointer-coarse:h-11!">
              <TabsTrigger value="orders" className="flex-none px-0.5 group-data-horizontal/tabs:after:bottom-[-4px]">
                Заказы
              </TabsTrigger>
              <TabsTrigger value="check" className="flex-none px-0.5 group-data-horizontal/tabs:after:bottom-[-4px]">
                Сверка со счетами
              </TabsTrigger>
            </TabsList>
          </div>
          {/* отступ сверху — у вкладки, а не у прокрутки: иначе липкая шапка таблицы встаёт на 20 px ниже края */}
          <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 pb-10">
            <TabsContent value="orders" className="pt-5">
              <OrdersTab active={open && tab === 'orders'} />
            </TabsContent>
            <TabsContent value="check" className="pt-5">
              <CheckTab active={open && tab === 'check'} />
            </TabsContent>
          </div>
        </Tabs>
        <SheetFooter className="mt-0 flex-row flex-wrap items-center gap-2 border-t px-5 py-3">
          {/* на телефоне — короткие подписи (полные — в названии кнопки для чтения с экрана), обе кнопки в одну строку */}
          <Button type="button" variant="outline" onClick={() => void downloadHistory()} aria-label="Выгрузить всю историю (JSON)" className="pointer-coarse:h-9">
            <Download data-icon="inline-start" />
            <span className="max-sm:hidden">Выгрузить всю историю (JSON)</span>
            <span aria-hidden className="sm:hidden">
              Выгрузить JSON
            </span>
          </Button>
          <Button type="button" variant="outline" onClick={() => void importHistoryFile()} aria-label="Загрузить из файла…" className="pointer-coarse:h-9">
            <Upload data-icon="inline-start" />
            <span className="max-sm:hidden">Загрузить из файла…</span>
            <span aria-hidden className="sm:hidden">
              Загрузить…
            </span>
          </Button>
        </SheetFooter>
        <style>{'[data-sonner-toast] { pointer-events: auto; }'}</style>
      </SheetContent>
    </Sheet>
  );
}
