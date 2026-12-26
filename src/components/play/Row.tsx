import type { ReactNode } from "react";

/** One setting of the More sheet. */
export function Row({ name, help, children }: { name: string; help?: string; children: ReactNode }) {
  return (
    <div className="flex min-h-16 items-center justify-between gap-4 py-2">
      <div>
        <p className="font-semibold">{name}</p>
        {help && <p className="text-sm text-dim">{help}</p>}
      </div>
      <div className="shrink-0">{children}</div>
    </div>
  );
}
