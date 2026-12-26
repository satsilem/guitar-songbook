// Asks the real LRCLIB for one song, as the app does, and prints counts and field names. Never a word of the lyrics.
//   npm run lyrics:check -- "<title>" "<artist>"
import { askLrclib, summary } from "../src/lib/lrclib.ts";
import { searchWords } from "../src/lib/song-rules.ts";

const [title = "", artist = ""] = process.argv.slice(2);
if (!title.trim()) {
  console.error('Usage: npm run lyrics:check -- "<title>" "<artist>"');
  process.exit(2);
}

const FIELDS = ["artistName", "albumName", "duration", "instrumental", "plainLyrics"];
try {
  const response = await askLrclib(searchWords(title, artist));
  const answer: unknown = await response.json().catch(() => null);
  console.log(summary(response.status, answer));
  const missing = Array.isArray(answer) && answer.length ? FIELDS.filter((field) => !(field in Object(answer[0]))) : [];
  if (missing.length) console.log(`missing: ${missing.join(", ")}`);
  if (!response.ok || !Array.isArray(answer) || !answer.length || missing.length) process.exitCode = 1;
} catch (error) {
  console.error(`No answer: ${(error as Error).name}`);
  process.exitCode = 1;
}
