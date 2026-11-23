// Уведомления: обычно справа внизу. Когда справа открыта боковая панель (карточка позиции, расценки, история,
// заявка, задача) — слева внизу, чтобы уведомление с «Вернуть» не закрывало кнопки панели.
// На телефоне — над нижней кнопкой «Скопировать для клиента».
import type { ReactElement } from 'react';
import { Toaster } from '@/components/ui/sonner.tsx';
import { useMediaQuery } from '@/hooks/useMediaQuery.ts';
import { useStore } from '@/store/store.ts';
import { useTasks } from '@/tasks/store.ts';

export function AppToaster(): ReactElement {
  const desktop = useMediaQuery('(min-width: 1024px)');
  const calcSheet = useStore((s) => s.ui.sheet != null);
  const taskSheet = useTasks((s) => s.screen === 'tasks' && s.openId != null);
  const onTasks = useTasks((s) => s.screen === 'tasks');
  const sideOpen = desktop && (onTasks ? taskSheet : calcSheet);
  return (
    <Toaster
      position={sideOpen ? 'bottom-left' : 'bottom-right'}
      visibleToasts={3}
      gap={10}
      offset={{ bottom: 20, right: 20, left: 20 }}
      mobileOffset={{ bottom: 'calc(80px + env(safe-area-inset-bottom))' }}
    />
  );
}
