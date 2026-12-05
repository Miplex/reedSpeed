import React, {
  createContext,
  useContext,
  useEffect,
  useId,
  useRef,
  useState,
} from "react";
export const ReaderSelectionContext = createContext(null);

// Reader-only presentation adapter. Values and callbacks belong to the caller.
export function ReaderSelection({
  label,
  children,
  value,
  onChange,
  disabled,
  ...props
}) {
  const config = useContext(ReaderSelectionContext);
  const [open, setOpen] = useState(false),
    [closing, setClosing] = useState(false);
  const dialog = useRef(null),
    trigger = useRef(null),
    timer = useRef(null);
  const id = useId();
  const options = React.Children.toArray(children)
    .flatMap((child) =>
      child?.type === "optgroup"
        ? React.Children.toArray(child.props.children)
        : [child],
    )
    .filter((child) => child?.type === "option");
  const current = options.find((o) => String(o.props.value) === String(value));
  useEffect(() => () => clearTimeout(timer.current), []);
  useEffect(() => {
    if (!open) return;
    dialog.current.showModal();
    dialog.current.querySelector('[aria-selected="true"]')?.focus();
    return () => dialog.current?.close();
  }, [open]);
  function dismiss(option) {
    if (closing) return;
    setClosing(true);
    timer.current = setTimeout(() => {
      dialog.current?.close();
      setOpen(false);
      setClosing(false);
      trigger.current?.focus({ preventScroll: true });
      if (option)
        onChange?.({
          target: { value: String(option.props.value) },
          currentTarget: { value: String(option.props.value) },
        });
    }, 140);
  }
  return (
    <div className="select-label reader-selection">
      {label && !config.hideLabel && <span>{label}</span>}
      <button
        ref={trigger}
        type="button"
        className={`reader-selection-trigger ${props.className || ""}`}
        title={props.title}
        role="combobox"
        aria-label={props["aria-label"] || label}
        aria-expanded={open}
        aria-haspopup="dialog"
        aria-controls={open ? id : undefined}
        disabled={disabled}
        onClick={() => setOpen(true)}
      >
        <span>{current?.props.children}</span>
        <span aria-hidden="true">⌄</span>
      </button>
      {open && (
        <dialog
          ref={dialog}
          id={id}
          className={`reader-selection-dialog ${closing ? "is-closing" : ""}`}
          aria-label={label}
          onCancel={(e) => {
            e.preventDefault();
            dismiss();
          }}
          onClick={(e) => {
            if (e.target === dialog.current) dismiss();
          }}
        >
          <header>
            <h2>{label}</h2>
            <button
              type="button"
              className="icon-button"
              aria-label={config.closeLabel}
              onClick={() => dismiss()}
            >
              ×
            </button>
          </header>
          <div
            className="reader-selection-options"
            role="listbox"
            aria-label={label}
            onKeyDown={(e) => {
              if (!["ArrowDown", "ArrowUp", "Home", "End"].includes(e.key))
                return;
              e.preventDefault();
              const rows = [
                ...e.currentTarget.querySelectorAll(
                  '[role="option"]:not(:disabled)',
                ),
              ];
              const at = rows.indexOf(document.activeElement);
              rows[
                e.key === "Home"
                  ? 0
                  : e.key === "End"
                    ? rows.length - 1
                    : (at + (e.key === "ArrowDown" ? 1 : -1) + rows.length) %
                      rows.length
              ]?.focus();
            }}
          >
            {options.map((option, index) => (
              <button
                key={index}
                type="button"
                role="option"
                aria-selected={String(option.props.value) === String(value)}
                disabled={closing || option.props.disabled}
                onClick={() => dismiss(option)}
              >
                <span>{option.props.children}</span>
                <span
                  className="reader-selection-indicator"
                  aria-hidden="true"
                />
              </button>
            ))}
          </div>
        </dialog>
      )}
    </div>
  );
}
