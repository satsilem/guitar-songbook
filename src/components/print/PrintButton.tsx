"use client";

/** The browser's own dialog prints on paper and saves a PDF. */
export function PrintButton() {
  return (
    <button type="button" className="button button-main" onClick={() => window.print()}>
      Print or save as PDF
    </button>
  );
}
