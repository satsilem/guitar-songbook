import { useRef, useState, type ReactNode } from "react";
import { Sheet } from "./Sheet";

type LoadedSheetProps<T> = {
  title: string;
  /** What the button that opens it says. */
  button: string;
  load: () => Promise<T>;
  children: (answer: T) => ReactNode;
};

/** A button and the sheet it opens, filled from the server each time. */
export function LoadedSheet<T>({ title, button, load, children }: LoadedSheetProps<T>) {
  const sheet = useRef<HTMLDialogElement>(null);
  const [answer, setAnswer] = useState<{ got: T } | "loading" | "failed">("loading");

  function open() {
    setAnswer("loading");
    sheet.current?.showModal();
    load().then((got) => setAnswer({ got }), () => setAnswer("failed"));
  }

  return (
    <>
      <button type="button" className="button font-normal" aria-haspopup="dialog" onClick={open}>{button}</button>
      <Sheet ref={sheet} title={title}>
        <p role="status" className="text-dim empty:hidden">{answer === "loading" && "Loading"}</p>
        <p role="alert" className="text-alert empty:hidden">{answer === "failed" && "No connection. Close this and try again."}</p>
        {typeof answer === "object" && children(answer.got)}
      </Sheet>
    </>
  );
}
