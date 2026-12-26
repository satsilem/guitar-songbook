// Stands in for https://lrclib.net in the browser tests: node e2e/lrclib-stub.mjs <port>.
// The words are made up. The title says which case is wanted. /seen lists what was asked.
import { createServer } from "node:http";

const WORDS = ["The kettle sings to no one", "A spoon forgets the tea", "", "[Chorus]", "Nine buttons on the table", "And one is lent to me"];
const seen = [];
let id = 0;
const record = (over = {}) => ({
  id: ++id, name: "Any", trackName: "Any", artistName: "The Spoons", albumName: "Kitchen", duration: 185,
  instrumental: false, plainLyrics: WORDS.join("\n"), syncedLyrics: null, ...over,
});

function resultsFor(title, artist) {
  if (title.includes("nothing")) return [];
  if (title.includes("instrumental")) return [record({ instrumental: true, plainLyrics: null })];
  if (title.includes("title alone") && artist) return [];
  return [
    record({ artistName: "Forks", albumName: "Drawer", duration: 61, plainLyrics: "A fork alone\nIs only half a song" }),
    ...["Kitchen", "Kitchen, live", "Best of", "Tea", "Cups"].map((albumName, i) =>
      record({ albumName, plainLyrics: i % 2 ? WORDS.join("\n").toUpperCase() : WORDS.join("\n") })),
  ];
}

createServer((request, response) => {
  const url = new URL(request.url, "http://localhost");
  const answer = (status, body, headers = {}) =>
    response.writeHead(status, { "Content-Type": "application/json", ...headers }).end(JSON.stringify(body));

  if (url.pathname === "/seen") return answer(200, seen);
  const title = url.searchParams.get("track_name");
  const artist = url.searchParams.get("artist_name");
  seen.push({ path: url.pathname, title, artist, headers: request.headers });
  if (url.pathname !== "/api/search") return answer(404, {});
  if (!title || !request.headers["user-agent"]) return answer(400, {});
  if (title.includes("busy")) return answer(429, {}, { "Retry-After": "30" });
  setTimeout(() => answer(200, resultsFor(title, artist)), title.includes("slow") ? 9_000 : 0);
}).listen(Number(process.argv[2]));
