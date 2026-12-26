type StepperProps = {
  name: string;
  children: React.ReactNode;
  less: () => void;
  more: () => void;
  lessLabel: string;
  moreLabel: string;
  atMin?: boolean;
  atMax?: boolean;
};

export function Stepper({ name, children, less, more, lessLabel, moreLabel, atMin, atMax }: StepperProps) {
  return (
    <div role="group" aria-label={name} className="flex items-center justify-center gap-1">
      <button type="button" className="button px-0 text-2xl" aria-label={lessLabel} disabled={atMin} onClick={less}>−</button>
      <div className="relative grid min-h-12 min-w-14 content-center rounded-lg text-center leading-tight has-focus-visible:outline-3 has-focus-visible:outline-chord">
        <span className="text-xs text-dim" aria-hidden="true">{name}</span>
        {children}
      </div>
      <button type="button" className="button px-0 text-2xl" aria-label={moreLabel} disabled={atMax} onClick={more}>+</button>
    </div>
  );
}
