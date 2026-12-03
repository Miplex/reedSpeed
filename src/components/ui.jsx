import React, { useEffect, useRef, useId } from "react";
import { ArrowRight, BookOpen, X, LoaderCircle } from "lucide-react";
export function Button({
  children,
  variant = "primary",
  className = "",
  ...props
}) {
  return (
    <button className={`button ${variant} ${className}`} {...props}>
      {children}
    </button>
  );
}
export function IconButton({ label, children, ...props }) {
  return (
    <button className="icon-button" aria-label={label} title={label} {...props}>
      {children}
    </button>
  );
}
export function Card({ children, className = "", ...props }) {
  return (
    <section className={`card ${className}`} {...props}>
      {children}
    </section>
  );
}
export function Input(props) {
  return <input className="input" {...props} />;
}
export function Select({ label, children, ...props }) {
  return (
    <label className="select-label">
      {label && <span>{label}</span>}
      <select {...props}>{children}</select>
    </label>
  );
}
export function Badge({ children, className = "" }) {
  return <span className={`badge ${className}`}>{children}</span>;
}
export function ProgressBar({ value, label }) {
  return (
    <div
      className="progress"
      role="progressbar"
      aria-label={label}
      aria-valuenow={Math.round(value)}
      aria-valuemin="0"
      aria-valuemax="100"
    >
      <span style={{ width: `${Math.min(100, Math.max(0, value))}%` }} />
    </div>
  );
}
export function Tabs({ options, value, onChange, label }) {
  return (
    <div className="tabs" role="group" aria-label={label}>
      {options.map((o) => (
        <button
          key={o.value}
          aria-pressed={value === o.value}
          className={value === o.value ? "selected" : ""}
          onClick={() => onChange(o.value)}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}
export function Modal({ title, onClose, closeLabel, children }) {
  const ref = useRef();
  const id = useId();
  useEffect(() => {
    const dialog = ref.current;
    dialog.showModal();
    return () => dialog.close();
  }, []);
  return (
    <dialog
      aria-labelledby={id}
      ref={ref}
      className="modal"
      onCancel={onClose}
      onClick={(e) => {
        if (e.target === ref.current) onClose();
      }}
    >
      <div className="modal-head">
        <h2 id={id}>{title}</h2>
        <IconButton label={closeLabel} onClick={onClose}>
          <X size={20} />
        </IconButton>
      </div>
      {children}
    </dialog>
  );
}
export function ConfirmDialog({
  title,
  body,
  confirm,
  cancel,
  closeLabel,
  onConfirm,
  onClose,
}) {
  return (
    <Modal title={title} closeLabel={closeLabel} onClose={onClose}>
      <p>{body}</p>
      <div className="actions">
        <Button variant="secondary" onClick={onClose}>
          {cancel}
        </Button>
        <Button variant="danger" onClick={onConfirm}>
          {confirm}
        </Button>
      </div>
    </Modal>
  );
}
export function Dropdown({ label, ariaLabel, children }) {
  return (
    <details className="dropdown">
      <summary aria-label={ariaLabel}>{label}</summary>
      <div className="dropdown-content">{children}</div>
    </details>
  );
}
export function EmptyState({ title, body, action, compact = false }) {
  return (
    <div className={`empty-state ${compact ? "compact" : ""}`}>
      <div className="empty-icon">
        <BookOpen size={28} strokeWidth={1.5} />
      </div>
      <h3>{title}</h3>
      <p>{body}</p>
      {action}
    </div>
  );
}
export function LoadingState({ label }) {
  return (
    <div className="loading" role="status">
      <LoaderCircle className="spin" />
      {label}
    </div>
  );
}
export function Toast({ message }) {
  return (
    message && (
      <div className="toast" role="status">
        {message}
      </div>
    )
  );
}
export function TextCard({
  text,
  t,
  onOpen,
  featured = false,
  analysis,
  footer,
}) {
  return (
    <button
      className={`text-card ${featured ? "featured" : ""}`}
      onClick={() => onOpen(text)}
    >
      <div className={`text-art art-${text.category}`} aria-hidden="true">
        <div className="art-orbit" />
        <BookOpen size={36} strokeWidth={1} />
        <span>{text.language.toUpperCase()}</span>
      </div>
      <div className="text-card-body">
        <div className="eyebrow">
          {t(text.category)}
          <span>·</span>
          {t(text.difficulty)}
        </div>
        <h3 dir={text.language === "ar" ? "rtl" : "auto"} lang={text.language}>
          {text.title}
        </h3>
        <p dir={text.language === "ar" ? "rtl" : "auto"} lang={text.language}>
          {(text.excerpt || text.body).slice(0, 115)}…
        </p>
        <div className="text-meta">
          <span>
            {analysis.words} {t("words")}
            <span className="dot">·</span>
            {Math.max(1, Math.ceil(analysis.words / 180))} {t("min")}
          </span>
          <ArrowRight className="directional-icon" size={19} />
        </div>
        {footer}
      </div>
    </button>
  );
}
