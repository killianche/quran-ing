import { useEffect, useRef } from 'react';
import { suppressNativeTabBar } from '../lib/nativeTabBar';
import { mountAdmin } from '../../services/afisha/admin.js';
import template from '../../services/afisha/admin.html?raw';
import styles from '../../services/afisha/admin.css?raw';

export default function AfishaEditor({ base, close }: { base: string; close: () => void }) {
  const host = useRef<HTMLDivElement>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const container = host.current!;
    const modal = dialog.current!;
    const root = container.shadowRoot ?? container.attachShadow({ mode: 'open' });
    // Only bundle the project's static form. Event data is assigned as text by mountAdmin.
    const form = new DOMParser().parseFromString(template, 'text/html').querySelector('main')!;
    const sheet = document.createElement('style');
    sheet.textContent = styles;
    root.replaceChildren(sheet, form);
    const dispose = mountAdmin(root, base, close);
    const restoreBar = suppressNativeTabBar();
    modal.showModal();
    return () => {
      modal.close();
      dispose();
      restoreBar();
    };
  }, [base, close]);
  return (
    <dialog ref={dialog} className="af-admin" aria-label="Управление афишей" onCancel={e => {
      e.preventDefault();
      const root = host.current?.shadowRoot;
      if (root?.querySelector('dialog[open]')) return;
      root?.querySelector<HTMLButtonElement>('#logout')?.click();
    }}>
      <div ref={host} />
    </dialog>
  );
}
