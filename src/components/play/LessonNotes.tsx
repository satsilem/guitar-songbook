export function LessonNotes({ notes }: { notes: string }) {
  return (
    <details className="mt-3 break-inside-avoid rounded-lg border border-line px-4">
      <summary className="min-h-12 cursor-pointer content-center font-semibold">Lesson notes</summary>
      <p className="pb-3 whitespace-pre-wrap">{notes}</p>
    </details>
  );
}
