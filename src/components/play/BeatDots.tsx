/** One dot for each beat of the bar, at the top edge. The first is larger. Upright, it fits between two columns. */
export function BeatDots({ count, lit, upright }: { count: number; lit: number; upright: boolean }) {
  return (
    <div aria-hidden="true" data-testid="beat" className="pointer-events-none fixed inset-x-0 top-[max(0.5rem,env(safe-area-inset-top))] flex justify-center">
      <div className={`flex items-center gap-3 rounded-full bg-stage/85 ${upright ? "w-9 flex-col py-3" : "h-9 px-4"}`}>
        {Array.from({ length: count }, (_, beat) => (
          <span key={beat} data-lit={beat === lit ? "" : undefined} className={`rounded-full ${beat === 0 ? "size-6" : "size-4"} ${beat === lit ? "bg-chord" : "bg-line"}`} />
        ))}
      </div>
    </div>
  );
}
