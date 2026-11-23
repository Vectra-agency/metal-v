// Защита от «белого экрана»: ошибка отрисовки в любом месте показывает понятный экран вместо пустой страницы.
// Заказ, расценки и настройки КП лежат в браузере (localStorage) — после перезагрузки они на месте.
// Если ошибка повторяется из-за самого заказа, «Начать новый заказ» убирает только заказ (расценки и КП остаются).
// Обёртка для отдельной панели (scope="panel") — компактная плашка с «Повторить», остальное приложение работает.
import { Component, type ErrorInfo, type ReactNode } from 'react';
import { Button } from '@/components/ui/button.tsx';
import { Copy, FilePlus2, TriangleAlert } from '@/components/common/icons.ts';
import { RotateCcw } from 'lucide-react';

interface Props {
  children: ReactNode;
  /** app — весь экран; panel — плашка на месте упавшей панели */
  scope?: 'app' | 'panel';
  /** подпись панели для отчёта: «Карточка позиции» */
  label?: string;
}

interface State {
  error: Error | null;
  copied: boolean;
}

const ORDER_KEY = 'metalcalc.order.v1';

function report(error: Error, label?: string): string {
  return [
    `Ошибка: ${error.message}`,
    label ? `Где: ${label}` : '',
    `Адрес: ${location.href}`,
    `Время: ${new Date().toLocaleString('ru-RU')}`,
    `Браузер: ${navigator.userAgent}`,
    '',
    (error.stack ?? '').split('\n').slice(0, 12).join('\n'),
  ]
    .filter((l, i) => l || i > 3)
    .join('\n');
}

export class ErrorBoundary extends Component<Props, State> {
  state: State = { error: null, copied: false };

  static getDerivedStateFromError(error: Error): Partial<State> {
    return { error };
  }

  componentDidCatch(error: Error, info: ErrorInfo): void {
    console.error('[ErrorBoundary]', this.props.label ?? this.props.scope ?? 'app', error, info.componentStack);
  }

  private copy = async () => {
    if (!this.state.error) return;
    try {
      await navigator.clipboard.writeText(report(this.state.error, this.props.label));
      this.setState({ copied: true });
      setTimeout(() => this.setState({ copied: false }), 2000);
    } catch {
      /* буфер недоступен — отчёт есть в консоли */
    }
  };

  private retry = () => this.setState({ error: null });

  private resetOrder = () => {
    try {
      localStorage.removeItem(ORDER_KEY);
    } catch {
      /* хранилище недоступно */
    }
    location.reload();
  };

  render(): ReactNode {
    const { error, copied } = this.state;
    if (!error) return this.props.children;

    if (this.props.scope === 'panel') {
      return (
        <div role="alert" className="m-4 flex flex-col gap-3 rounded-xl border border-danger/30 bg-danger-soft p-4 text-sm">
          <div className="flex items-start gap-2.5">
            <TriangleAlert aria-hidden className="mt-0.5 size-4 shrink-0 text-danger" />
            <div className="min-w-0">
              <p className="font-semibold text-foreground">{this.props.label ? `«${this.props.label}» не открылась` : 'Блок не отрисовался'}</p>
              <p className="mt-0.5 break-words text-muted-foreground">{error.message}</p>
            </div>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button size="sm" variant="outline" onClick={this.retry}>
              <RotateCcw data-icon="inline-start" />
              Повторить
            </Button>
            <Button size="sm" variant="ghost" onClick={() => void this.copy()}>
              <Copy data-icon="inline-start" />
              {copied ? 'Скопировано' : 'Скопировать отчёт'}
            </Button>
          </div>
        </div>
      );
    }

    return (
      <div role="alert" className="relative flex min-h-dvh items-center justify-center overflow-hidden bg-background p-6">
        <div aria-hidden className="bg-blueprint pointer-events-none absolute inset-0 opacity-70" />
        <div className="surface-card relative w-full max-w-md p-6 sm:p-8">
          <div className="mb-5 flex size-11 items-center justify-center rounded-xl bg-danger-soft text-danger ring-1 ring-danger/20">
            <TriangleAlert aria-hidden className="size-5" />
          </div>
          <h1 className="text-xl font-semibold tracking-tight">Что-то пошло не так</h1>
          <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
            Экран не отрисовался из-за ошибки в программе. Заказ, расценки и настройки КП сохранены в браузере — после
            перезагрузки они на месте.
          </p>
          <pre className="mt-4 max-h-28 overflow-auto rounded-lg bg-surface px-3 py-2 font-mono text-xs leading-relaxed whitespace-pre-wrap text-muted-foreground">
            {error.message}
          </pre>
          <div className="mt-6 flex flex-col gap-2 sm:flex-row sm:flex-wrap">
            <Button size="lg" onClick={() => location.reload()}>
              <RotateCcw data-icon="inline-start" />
              Перезагрузить
            </Button>
            <Button size="lg" variant="outline" onClick={() => void this.copy()}>
              <Copy data-icon="inline-start" />
              {copied ? 'Скопировано' : 'Скопировать отчёт'}
            </Button>
          </div>
          <div className="mt-5 border-t pt-4 text-xs text-muted-foreground">
            Ошибка повторяется после перезагрузки?{' '}
            <button type="button" onClick={this.resetOrder} className="inline-flex items-center gap-1 font-medium text-foreground underline-offset-4 hover:underline">
              <FilePlus2 aria-hidden className="size-3.5" />
              Начать новый заказ
            </button>{' '}
            — текущий заказ удалится из браузера, расценки и настройки КП останутся.
          </div>
        </div>
      </div>
    );
  }
}
