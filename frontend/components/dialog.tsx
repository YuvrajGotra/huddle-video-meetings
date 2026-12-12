"use client";

import { X } from "lucide-react";
import { useEffect, useId, useRef, type ReactNode } from "react";

export function Dialog({ title, description, icon, children, onClose, busy }: {
  title: string;
  description?: string;
  icon: ReactNode;
  children: ReactNode;
  onClose: () => void;
  busy?: boolean;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const descriptionId = useId();

  useEffect(() => {
    const element = dialog.current;
    if (!element) return;
    element.showModal();
    element.querySelector<HTMLInputElement>("input:not([readonly])")?.focus();
    return () => element.close();
  }, []);

  return (
    <dialog
      ref={dialog}
      className="dialog"
      aria-labelledby={titleId}
      aria-describedby={description ? descriptionId : undefined}
      onCancel={(event) => { event.preventDefault(); if (!busy) onClose(); }}
      onClick={(event) => { if (event.target === event.currentTarget && !busy) onClose(); }}
    >
      <div className="dialog-inner">
        <button className="icon-button dialog-close" onClick={onClose} disabled={busy} aria-label="Close dialog"><X size={19} /></button>
        <span className="dialog-icon" aria-hidden="true">{icon}</span>
        <h2 id={titleId}>{title}</h2>
        {description && <p id={descriptionId} className="dialog-description">{description}</p>}
        {children}
      </div>
    </dialog>
  );
}
