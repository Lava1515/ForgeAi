// Modal: the one pop-up. Focus is kept inside, Escape and a click on the backdrop close it, focus goes back to where it was.
// Props:
//   open (default true), onClose, title, footer, size 'sm' | 'md' (default) | 'lg' | 'xl' | 'wide' (sm=24rem, md=28rem, lg=42rem, wide=48rem, xl=56rem),
//   tone 'default' | 'danger' (red border), role 'dialog' (default) | 'alertdialog',
//   onBeforeClose() - asked before Escape, the backdrop and the X close it; return false (or a promise of false) to keep it open
//                     (use it for "you have unsaved changes"). It is not asked when the parent just sets open to false.
//   layout 'simple' (default: padding, title, body, footer) | 'sheet' (header bar with icon, title, description and an X;
//          a body that scrolls inside the panel; a footer bar that stays at the bottom - what ChannelModal and ProductModal use; the daily-limit box in PublishYouTube is the simple layout).
//   Sheet only: icon (lucide component), description, headerSize 'md' | 'sm', showClose (default true), closeTestId (data-cy of the X),
//               bodyClassName (default "p-6"; give your own padding/grid), footerAlign 'between' (default) | 'end', className (on the panel).
//   Put data-autofocus on the element that should get focus first; otherwise the first field or button of the body does.
//   <Modal title="Delete this?" onClose={close} footer={<><Button onClick={close}>Cancel</Button><Button variant="danger">Delete</Button></>}>...</Modal>
import React, { useCallback, useEffect, useId, useRef } from 'react';
import { createPortal } from 'react-dom';
import { X } from 'lucide-react';
import IconButton from './IconButton.jsx';

const FOCUSABLE = 'button:not([disabled]),[href],input:not([disabled]),select:not([disabled]),textarea:not([disabled]),[tabindex]:not([tabindex="-1"])';
const WIDTHS = { sm: '!max-w-sm', md: '', lg: '!max-w-2xl', wide: '!max-w-3xl', xl: '!max-w-4xl' };
const SHEET_WIDTHS = { sm: 'max-w-sm', md: 'max-w-md', lg: 'max-w-2xl', wide: 'max-w-3xl', xl: 'max-w-4xl' };

// Open modals, newest last: only the top one reacts to Escape and Tab (a Modal can open inside another one).
const openStack = [];

export default function Modal({
  open = true, onClose, onBeforeClose, title, description, icon: Icon, footer, size = 'md', tone = 'default', role = 'dialog',
  layout = 'simple', headerSize = 'md', showClose, closeTestId, bodyClassName = 'p-6', footerAlign = 'between', className = '', children,
}) {
  const panelRef = useRef(null);
  const bodyRef = useRef(null);
  const titleId = useId();
  const descId = useId();
  // Callers pass inline arrows; refs keep the effect from re-running (and stealing focus) on every render.
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;
  const guardRef = useRef(onBeforeClose);
  guardRef.current = onBeforeClose;

  const requestClose = useCallback(async () => {
    const allowed = guardRef.current ? await guardRef.current() : true;
    if (allowed !== false) onCloseRef.current?.();
  }, []);

  useEffect(() => {
    if (!open) return undefined;
    const token = {};
    openStack.push(token);
    const previous = document.activeElement;
    const panel = panelRef.current;
    if (!panel.contains(document.activeElement)) {
      (panel.querySelector('[data-autofocus]') || bodyRef.current?.querySelector(FOCUSABLE) || panel.querySelector(FOCUSABLE) || panel).focus();
    }

    const onKey = (e) => {
      if (openStack[openStack.length - 1] !== token) return;
      if (e.key === 'Escape') {
        e.stopPropagation();
        requestClose();
        return;
      }
      if (e.key !== 'Tab') return;
      const items = [...panel.querySelectorAll(FOCUSABLE)];
      if (items.length === 0) { e.preventDefault(); panel.focus(); return; }
      const first = items[0];
      const last = items[items.length - 1];
      if (e.shiftKey && (document.activeElement === first || document.activeElement === panel)) { e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
    };
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('keydown', onKey);
      const at = openStack.indexOf(token);
      if (at >= 0) openStack.splice(at, 1);
      previous?.focus?.();
    };
  }, [open, requestClose]);

  if (!open || typeof document === 'undefined') return null;

  const sheet = layout === 'sheet';
  const small = headerSize === 'sm';
  const closeButton = (showClose ?? sheet) && <IconButton icon={<X className="h-5 w-5" aria-hidden="true" />} size="sm" aria-label="Close dialog" title="Close dialog" onClick={requestClose} data-cy={closeTestId} className="shrink-0 !h-auto !w-auto p-1.5" />;
  const ariaProps = {
    role,
    'aria-modal': true,
    'aria-labelledby': title ? titleId : undefined,
    'aria-describedby': description ? descId : undefined,
  };

  const panel = sheet ? (
    <div
      ref={panelRef}
      tabIndex={-1}
      {...ariaProps}
      className={`w-full ${SHEET_WIDTHS[size] || SHEET_WIDTHS.md} max-h-[92vh] flex flex-col overflow-hidden rounded-2xl border bg-ink-900 shadow-2xl animate-in ${tone === 'danger' ? 'border-rose-500/40' : 'border-ink-800'} ${className}`}
    >
      <div className={`flex shrink-0 items-center justify-between gap-3 border-b border-ink-800 px-6 py-4 ${small ? 'bg-ink-950/50' : 'bg-ink-900/60'}`}>
        <div className={`flex min-w-0 items-center ${small ? 'gap-2.5' : 'gap-3'}`}>
          {Icon && (
            <span className={`shrink-0 border border-ember-500/20 bg-ember-500/10 text-ember-400 ${small ? 'rounded-md p-1.5' : 'rounded-xl p-2.5'}`}>
              {React.isValidElement(Icon) ? Icon : <Icon className={small ? 'h-4 w-4' : 'h-5 w-5'} aria-hidden="true" />}
            </span>
          )}
          <div className="min-w-0">
            {title && <h2 id={titleId} className={small ? 'line-clamp-1 text-sm font-semibold text-ink-100' : 'flex items-center gap-2 text-base font-semibold text-ink-50'}>{title}</h2>}
            {description && <p id={descId} className={small ? 'text-caption text-ink-400' : 'text-xs text-ink-400'}>{description}</p>}
          </div>
        </div>
        {closeButton}
      </div>
      <div ref={bodyRef} className={`min-h-0 flex-1 overflow-y-auto ${bodyClassName}`}>{children}</div>
      {footer && (
        <div className={`flex shrink-0 flex-wrap items-center gap-3 border-t border-ink-800 bg-ink-950/60 px-6 py-4 ${footerAlign === 'end' ? 'justify-end' : 'justify-between'}`}>{footer}</div>
      )}
    </div>
  ) : (
    <div
      ref={panelRef}
      tabIndex={-1}
      {...ariaProps}
      className={`modal-panel ${WIDTHS[size] || ''} max-h-[92vh] overflow-y-auto ${tone === 'danger' ? '!border-rose-500/40' : ''} ${className}`}
    >
      {/* Simple layout: the children sit straight in the padded panel, as before the refactor, so a focus ring is never cut off. */}
      {closeButton ? (
        <div className="mb-2 flex items-start justify-between gap-3">
          {title && <h3 id={titleId} className="flex items-center gap-2 text-lg font-semibold text-ink-50">{title}</h3>}
          {closeButton}
        </div>
      ) : (title && <h3 id={titleId} className="text-lg font-semibold text-ink-50 mb-2 flex items-center gap-2">{title}</h3>)}
      {description && <p id={descId} className="mb-2 text-sm text-ink-300">{description}</p>}
      {children}
      {footer && <div className="flex justify-end gap-3 mt-5">{footer}</div>}
    </div>
  );

  return createPortal(
    <div className="modal-backdrop" onMouseDown={(e) => e.target === e.currentTarget && requestClose()}>
      {panel}
    </div>,
    document.body,
  );
}
