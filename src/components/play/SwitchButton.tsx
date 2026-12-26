export type Switch = { on: boolean; set: (on: boolean) => void };

export function SwitchButton({ name, on, set, disabled }: Switch & { name: string; disabled?: boolean }) {
  return (
    <button type="button" role="switch" aria-checked={on} aria-label={name} disabled={disabled} className={`button shrink-0 ${on ? "border-chord text-chord" : "font-normal"}`} onClick={() => set(!on)}>
      {on ? "On" : "Off"}
    </button>
  );
}
