import { useEffect, useRef } from "react";
import type { ButtonHTMLAttributes, ReactNode } from "react";
import { X } from "lucide-react";
export function IconButton({
  label,
  children,
  active,
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & {
  label: string;
  active?: boolean;
}) {
  return (
    <button
      {...props}
      aria-label={label}
      title={label}
      className={`icon-button ${active ? "active" : ""} ${props.className || ""}`}
    >
      {children}
    </button>
  );
}
export function Slider({
  label,
  value,
  min = 0,
  max = 1,
  step = 0.01,
  onChange,
  display,
}: {
  label: string;
  value: number;
  min?: number;
  max?: number;
  step?: number;
  onChange: (n: number) => void;
  display?: string;
}) {
  return (
    <label className="slider-label">
      <span>
        {label}
        <b>{display ?? Math.round(value * 100) + "%"}</b>
      </span>
      <input
        aria-label={label}
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(e) => onChange(+e.target.value)}
      />
    </label>
  );
}
export function Modal({
  title,
  subtitle,
  children,
  close,
  wide,
}: {
  title: string;
  subtitle?: string;
  children: ReactNode;
  close: () => void;
  wide?: boolean;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current!;
    d.showModal();
    const esc = (e: Event) => {
      e.preventDefault();
      close();
    };
    d.addEventListener("cancel", esc);
    return () => {
      d.removeEventListener("cancel", esc);
      d.close();
    };
  }, [close]);
  return (
    <dialog
      ref={ref}
      className={`modal ${wide ? "wide" : ""}`}
      onClick={(e) => {
        if (e.target === ref.current) close();
      }}
    >
      <header>
        <div>
          <h2>{title}</h2>
          {subtitle && <p>{subtitle}</p>}
        </div>
        <IconButton label="Close dialog" onClick={close}>
          <X size={19} />
        </IconButton>
      </header>
      {children}
    </dialog>
  );
}
export function Waveform({
  values,
  seed = 1,
  color = "currentColor",
}: {
  values?: Float32Array;
  seed?: number;
  color?: string;
}) {
  const bars = 90;
  return (
    <svg
      className="waveform"
      viewBox={`0 0 ${bars * 3} 40`}
      preserveAspectRatio="none"
      aria-hidden="true"
    >
      {Array.from({ length: bars }, (_, i) => {
        let v = 0;
        if (values) {
          const start = Math.floor((i * values.length) / bars),
            end = Math.min(
              values.length,
              start + Math.floor(values.length / bars),
            );
          for (
            let j = start;
            j < end;
            j += Math.max(1, Math.floor((end - start) / 32))
          )
            v = Math.max(v, Math.abs(values[j]));
        } else
          v =
            Math.abs(Math.sin(i * 3.1 + seed) * Math.sin(i * 0.63 + seed)) *
            0.85;
        const h = Math.max(1, v * 34);
        return (
          <rect
            key={i}
            x={i * 3}
            y={20 - h / 2}
            width="1.5"
            height={h}
            rx=".75"
            fill={color}
          />
        );
      })}
    </svg>
  );
}
export function Meter({
  analyser,
  horizontal = false,
}: {
  analyser?: AnalyserNode | null;
  horizontal?: boolean;
}) {
  const ref = useRef<HTMLDivElement>(null),
    peak = useRef(0);
  useEffect(() => {
    let raf = 0,
      last = 0;
    const values = new Uint8Array(128);
    const update = (time: number) => {
      if (time - last > 55) {
        let rms = 0;
        if (analyser) {
          analyser.getByteTimeDomainData(values);
          for (const v of values) rms += ((v - 128) / 128) ** 2;
          rms = Math.sqrt(rms / 128);
        }
        const level = Math.max(
          0,
          Math.min(100, ((20 * Math.log10(rms + 0.00001) + 54) / 54) * 100),
        );
        peak.current = Math.max(level, peak.current - 4);
        if (ref.current) {
          ref.current.style.setProperty("--level", `${peak.current}%`);
          ref.current.classList.toggle("hot", level > 96);
        }
        last = time;
      }
      raf = requestAnimationFrame(update);
    };
    raf = requestAnimationFrame(update);
    return () => cancelAnimationFrame(raf);
  }, [analyser]);
  return (
    <div
      ref={ref}
      className={`meter ${horizontal ? "horizontal" : ""}`}
      aria-label="Live audio level"
    >
      <i />
      <i />
    </div>
  );
}
