import { getSession } from "@/lib/auth";
import { MAX_FILE_BYTES, MAX_SONGS } from "@/lib/backup";
import { exportLibrary } from "@/lib/library";
import { MAX_LISTS } from "@/lib/song-rules";

/** Downloads every song with its notes, and every list. The file may hold copyrighted lyrics: for the owner alone. */
export async function GET() {
  if (!(await getSession())) return new Response("Signed out", { status: 401 });
  const day = new Date().toISOString().slice(0, 10);
  const library = await exportLibrary();
  const file = Buffer.from(JSON.stringify({ version: 1, ...library }));
  // Still a backup, but one to split by hand before Import takes it, so its name says so.
  const tooLarge = file.length > MAX_FILE_BYTES || library.songs.length > MAX_SONGS || library.lists.length > MAX_LISTS ? "-too-large-to-import" : "";
  return new Response(file, {
    headers: {
      "Content-Type": "application/json",
      "Cache-Control": "no-store",
      "Content-Disposition": `attachment; filename="guitar-songs-${day}${tooLarge}.json"`,
    },
  });
}
