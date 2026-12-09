import { useEffect, useRef, type ReactNode } from 'react';
import { requestPageSound } from './audio-interactions';
import { openModalDialog } from './browser-support';

/** Native dialog supplies focus trapping, Escape and focus restoration. */
export function Modal({ label, scene, onClose, children, sound = true }: {
  label: string; scene?: 'gate' | 'sword' | 'pavilion' | 'library' | 'mirror' | 'dawn';
  onClose: () => void; children: ReactNode; sound?: boolean;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = ref.current!;
    const close = openModalDialog(dialog, onClose);
    if (sound) requestPageSound();
    return () => { close(); if (sound) requestPageSound(); };
  }, []);
  return <dialog ref={ref} role="dialog" aria-modal="true" className="table-modal-backdrop" data-scene={scene} aria-label={label} onCancel={e => { e.preventDefault(); onClose(); }} onClick={e => { if (e.target === e.currentTarget) onClose(); }}>{children}</dialog>;
}
