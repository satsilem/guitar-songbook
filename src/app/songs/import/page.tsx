import type { Metadata } from "next";
import Link from "next/link";
import { ImportForm } from "@/components/ImportForm";
import { requireSession } from "@/lib/auth";

export const metadata: Metadata = { title: "Import" };

export default async function ImportPage() {
  await requireSession();
  return (
    <main className="mx-auto max-w-3xl px-4 pt-3 pb-20">
      <nav className="mb-3">
        <Link href="/songs" className="button font-normal">Songs</Link>
      </nav>
      <h1 className="text-3xl font-bold">Import songs</h1>
      <p className="mt-2 mb-6 text-dim">
        Choose a file made with Export, or a file of missing tempos and styles. You see what would change before anything is saved. An export
        file may hold copyrighted lyrics, so keep it for yourself.
      </p>
      <ImportForm />
    </main>
  );
}
