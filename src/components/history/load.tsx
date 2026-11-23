// Загрузка данных истории для вкладок панели: при открытии, после каждого изменения истории и по «Повторить»;
// ошибка — плашка с причиной и кнопкой «Повторить».
import { useEffect, useRef, useState, type ReactElement } from 'react';
import { RotateCw } from 'lucide-react';
import { Alert, AlertAction, AlertDescription, AlertTitle } from '@/components/ui/alert.tsx';
import { Button } from '@/components/ui/button.tsx';
import { TriangleAlert } from '@/components/common/icons.ts';
import { useStore } from '@/store/store.ts';

export type Load<T> = { state: 'loading' } | { state: 'error'; message: string } | { state: 'ready'; data: T };

/** Загрузка при открытии, после каждого изменения истории (version) и по «Повторить» */
export function useLoad<T>(enabled: boolean, fn: (signal: AbortSignal) => Promise<T>): [Load<T>, () => void] {
  const version = useStore((s) => s.history.version);
  const [st, setSt] = useState<Load<T>>({ state: 'loading' });
  const [attempt, setAttempt] = useState(0);
  const fnRef = useRef(fn);
  fnRef.current = fn;
  useEffect(() => {
    if (!enabled) return;
    const ctl = new AbortController();
    setSt((x) => (x.state === 'ready' ? x : { state: 'loading' }));
    fnRef.current(ctl.signal).then(
      (data) => !ctl.signal.aborted && setSt({ state: 'ready', data }),
      (e: Error) => !ctl.signal.aborted && setSt({ state: 'error', message: e.message }),
    );
    return () => ctl.abort();
  }, [enabled, version, attempt]);
  return [st, () => setAttempt((n) => n + 1)];
}

export function LoadError({ message, retry }: { message: string; retry: () => void }): ReactElement {
  return (
    <Alert variant="destructive" className="animate-fade-up">
      <TriangleAlert />
      <AlertTitle>Не удалось загрузить историю</AlertTitle>
      <AlertDescription>{message}</AlertDescription>
      <AlertAction>
        <Button type="button" size="sm" variant="outline" onClick={retry} className="text-foreground">
          <RotateCw data-icon="inline-start" />
          Повторить
        </Button>
      </AlertAction>
    </Alert>
  );
}
