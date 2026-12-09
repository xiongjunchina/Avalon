/** Window resize remains the fallback when older embedded browsers lack RO. */
export function observeElementSizes(elements: Element[], measure: () => void): () => void {
  if (typeof globalThis.ResizeObserver !== 'function') return () => {};
  const observer = new ResizeObserver(measure);
  elements.forEach(element => observer.observe(element));
  return () => observer.disconnect();
}

/** Native dialog supplies the top layer. Older browsers get the same overlay
 * with explicit keyboard containment and restoration instead of crashing. */
export function openModalDialog(dialog: HTMLDialogElement, onCancel: () => void): () => void {
  const previous = dialog.ownerDocument.activeElement as HTMLElement | null;
  const native = typeof dialog.showModal === 'function';
  const focusable = () => Array.from(dialog.querySelectorAll<HTMLElement>(
    'button:not([disabled]),a[href],input:not([disabled]),select:not([disabled]),textarea:not([disabled]),[tabindex]:not([tabindex="-1"])',
  )).filter(element => !element.hidden && element.getAttribute('aria-hidden') !== 'true');
  const keydown = (event: KeyboardEvent) => {
    if (event.key === 'Escape') { event.preventDefault(); onCancel(); }
    if (event.key !== 'Tab') return;
    const targets = focusable(), first = targets[0], last = targets.at(-1);
    if (!first) { event.preventDefault(); dialog.focus(); return; }
    const active = dialog.ownerDocument.activeElement;
    if (event.shiftKey && (active === first || active === dialog)) { event.preventDefault(); last!.focus(); }
    else if (!event.shiftKey && (active === last || active === dialog)) { event.preventDefault(); first.focus(); }
  };
  if (native) dialog.showModal();
  else {
    dialog.setAttribute('open', '');
    dialog.setAttribute('tabindex', '-1');
    dialog.addEventListener('keydown', keydown);
    (focusable()[0] ?? dialog).focus();
  }
  return () => {
    dialog.removeEventListener('keydown', keydown);
    if (native && typeof dialog.close === 'function') dialog.close();
    else dialog.removeAttribute('open');
    if (previous?.isConnected && typeof previous.focus === 'function') previous.focus();
  };
}
