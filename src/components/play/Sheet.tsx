import type { MouseEvent, ReactNode, Ref } from "react";

/** A panel at the bottom of the screen. Open it with showModal() on its ref. */
export function Sheet({ ref, title, children }: { ref: Ref<HTMLDialogElement>; title: string; children: ReactNode }) {
  // Safari has no closedby yet: there, a tap outside the panel lands on the dialog itself.
  function closeOutside(event: MouseEvent<HTMLDialogElement>) {
    const box = event.currentTarget.getBoundingClientRect();
    const inside = event.clientX >= box.left && event.clientX <= box.right && event.clientY >= box.top && event.clientY <= box.bottom;
    if (event.target === event.currentTarget && !inside) event.currentTarget.close();
  }

  return (
    <dialog
      ref={ref}
      aria-label={title}
      onClick={closeOutside}
      className="sheet mx-auto mt-auto mb-0 max-h-[85dvh] w-full max-w-2xl overflow-y-auto rounded-t-2xl border border-line bg-stage px-4 pt-3 pb-[max(1rem,env(safe-area-inset-bottom))] text-ink"
      {...{ closedby: "any" }}
    >
      <div className="mb-3 flex items-center justify-between gap-4">
        <h2 className="text-xl font-bold">{title}</h2>
        <form method="dialog">
          <button className="button font-normal">Close</button>
        </form>
      </div>
      {children}
    </dialog>
  );
}
