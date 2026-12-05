import ReaderRange from "./ReaderRange";
import React, { useContext, useEffect, useRef, useState } from "react";
import { ReaderSelectionContext } from "./ReaderSelection";
import { Modal } from "../../components/ui";
export function hexToHsv(hex) {
  const c = hex
      .replace("#", "")
      .match(/../g)
      .map((x) => parseInt(x, 16) / 255),
    max = Math.max(...c),
    min = Math.min(...c),
    d = max - min;
  let h =
    d === 0
      ? 0
      : max === c[0]
        ? ((c[1] - c[2]) / d) % 6
        : max === c[1]
          ? (c[2] - c[0]) / d + 2
          : (c[0] - c[1]) / d + 4;
  return [(h * 60 + 360) % 360, max === 0 ? 0 : (d / max) * 100, max * 100];
}
export function hsvToHex([h, s, v]) {
  s /= 100;
  v /= 100;
  const c = v * s,
    x = c * (1 - Math.abs(((h / 60) % 2) - 1)),
    m = v - c;
  const rgb =
    h < 60
      ? [c, x, 0]
      : h < 120
        ? [x, c, 0]
        : h < 180
          ? [0, c, x]
          : h < 240
            ? [0, x, c]
            : h < 300
              ? [x, 0, c]
              : [c, 0, x];
  return (
    "#" +
    rgb
      .map((n) =>
        Math.round((n + m) * 255)
          .toString(16)
          .padStart(2, "0"),
      )
      .join("")
  );
}
function Picker({ value, onChange, onClose, label, t }) {
  const original = useRef(value),
    [hsv, setHsv] = useState(() => hexToHsv(value)),
    [hex, setHex] = useState(value);
  const choose = (color, next = hexToHsv(color)) => {
    setHsv(next);
    setHex(color);
    onChange(color);
  };
  const presets = [
    "#fff9dd",
    "#f7f3e8",
    "#ead8b8",
    "#e8eee3",
    "#e7eff3",
    "#22252b",
    "#12151c",
    "#ffffff",
    "#202538",
    "#000000",
  ];
  return (
    <Modal
      title={label}
      closeLabel={t("close")}
      className="reader-color-dialog"
      onClose={() => {
        onChange(original.current);
        onClose();
      }}
    >
      <div
        className="reader-color-preview"
        style={{ background: hsvToHex(hsv) }}
        aria-label={t("selectedColor")}
      />
      <label className="reader-hex-field">
        {t("colorHex")}
        <input
          aria-label={t("colorHex")}
          dir="ltr"
          value={hex}
          maxLength={7}
          aria-invalid={!/^#[0-9a-f]{6}$/i.test(hex)}
          onChange={(e) => {
            const v = e.target.value;
            setHex(v);
            if (/^#[0-9a-f]{6}$/i.test(v)) {
              setHsv(hexToHsv(v));
              onChange(v.toLowerCase());
            }
          }}
        />
      </label>
      <output className="reader-rgb" dir="ltr">
        {t("colorRgb")}:{" "}
        {hsvToHex(hsv)
          .slice(1)
          .match(/../g)
          .map((v) => parseInt(v, 16))
          .join(", ")}
      </output>
      {["colorHue", "colorSaturation", "colorValue"].map((key, i) => (
        <label className="prompter-range" key={key}>
          <span>
            {t(key)}{" "}
            <output>
              {Math.round(hsv[i])}
              {i === 0 ? "°" : "%"}
            </output>
          </span>
          <ReaderRange
            type="range"
            aria-label={t(key)}
            min={0}
            max={i === 0 ? 359 : 100}
            step={1}
            value={hsv[i]}
            onChange={(e) => {
              const next = [...hsv];
              next[i] = Number(e.target.value);
              choose(hsvToHex(next), next);
            }}
          />
        </label>
      ))}
      <div
        className="reader-color-swatches"
        role="group"
        aria-label={t("colorPresets")}
      >
        {presets.map((color) => (
          <button
            type="button"
            key={color}
            aria-label={color}
            aria-pressed={hsvToHex(hsv) === color}
            style={{ "--swatch": color }}
            onClick={() => choose(color)}
          />
        ))}
      </div>
      <div className="reader-color-actions">
        <button
          type="button"
          className="button secondary"
          onClick={() => {
            onChange(original.current);
            onClose();
          }}
        >
          {t("cancel")}
        </button>
        <button
          type="button"
          className="button primary"
          disabled={!/^#[0-9a-f]{6}$/i.test(hex)}
          onClick={onClose}
        >
          {t("apply")}
        </button>
      </div>
    </Modal>
  );
}
export default function ReaderColorField({
  value,
  onChange,
  disabled,
  label,
  t,
}) {
  const mobile = useContext(ReaderSelectionContext),
    [open, setOpen] = useState(false);
  const trigger = useRef(null),
    original = useRef(value),
    wasOpen = useRef(false);
  const isMobile = !!mobile;
  useEffect(() => {
    if (!open && wasOpen.current)
      trigger.current?.focus({ preventScroll: true });
    wasOpen.current = open;
  }, [open]);
  useEffect(() => {
    if (!isMobile && open) {
      onChange(original.current);
      setOpen(false);
    }
  }, [isMobile, open]);
  if (!mobile)
    return (
      <label className="surface-color">
        {label}
        <input
          type="color"
          value={value}
          disabled={disabled}
          onChange={(e) => onChange(e.target.value)}
        />
      </label>
    );
  return (
    <>
      <div className="surface-color">
        <span>{label}</span>
        <button
          ref={trigger}
          className="reader-color-trigger"
          type="button"
          aria-label={label}
          disabled={disabled}
          onClick={() => {
            original.current = value;
            setOpen(true);
          }}
        >
          <span style={{ background: value }} />
          {value}
        </button>
      </div>
      {open && (
        <Picker
          value={value}
          label={label}
          t={t}
          onChange={onChange}
          onClose={() => setOpen(false)}
        />
      )}
    </>
  );
}
