import { suppressNativeTabBar } from '../lib/nativeTabBar';
import { useEffect, useRef, type ReactNode } from 'react';
import { Close } from './icons';
import { GLASS_BLUR } from '../lib/glass';

export function Button({
  label,
  action,
  children,
  disabled,
  kind = '',
}: {
  label: string;
  action: () => void;
  children: ReactNode;
  disabled?: boolean;
  kind?: string;
}) {
  return (
    <button
      type="button"
      className={'pod-icon ' + kind}
      aria-label={label}
      onClick={action}
      disabled={disabled}
    >
      {children}
    </button>
  );
}
export function Sheet({ title, close, children }: { title: string; close: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const node = ref.current!;
    node.showModal();
    const restore = suppressNativeTabBar();
    return () => { node.close(); restore(); };
  }, []);
  return (
    <dialog
      ref={ref}
      aria-label={title}
      className="pod-sheet"
      style={GLASS_BLUR}
      onCancel={close}
      onClick={(e) => {
        if (e.target === ref.current) close();
      }}
    >
      <div>
        <header>
          <h2>{title}</h2>
          <Button label="Закрыть" action={close}>
            <Close size={22} />
          </Button>
        </header>
        {children}
      </div>
    </dialog>
  );
}
