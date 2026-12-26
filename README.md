# Guitar Songbook

![Guitar Songbook: chords above the words, in any key, while you play](docs/cover.png)

A private songbook for guitar lessons, made for a phone or a tablet. Each chord stands above its syllable, and the key
and the capo change while you play.

| Songs | Playing | Chord diagrams |
|---|---|---|
| ![The song list on a phone, with search and filters](docs/songs.png) | ![A song on a phone, with chords above the words and controls for key and capo](docs/play.png) | ![The chords of a song, each with its finger drawing](docs/diagrams.png) |
| **Placing chords** | **Progressions** | **Circle of fifths** |
| ![Placing a chord by tapping a syllable](docs/place.png) | ![A four-chord progression in G, with key and tempo](docs/practice.png) | ![The circle of fifths, with G chosen](docs/circle.png) |

> I made this for my own lessons and share it as it is, without support. Fork it and change what you like.

## What it does

- Changes key and capo on screen, and shows chord diagrams and easier chords
- Searches by title, artist or style as you type, with filters for key, style and "no barre chords"
- Places chords in a text by tapping the words, and reads pasted sheets with chords above the lyrics
- Has a metronome and a way to tap the tempo
- Keeps lists for lessons, where a song has its own key and capo in each list
- Has 18 chord progressions to practise, and a circle of fifths
- Prints a song or a whole list
- Exports and imports every song and list as one file

It comes with five public-domain songs. Lyrics you add may be under copyright: keep your copy private.

## Setup

You need Node.js 22.18 or newer and Docker.

```bash
npm install
docker compose up -d --wait
cp .env.example .env.local
openssl rand -base64 32       # paste it into .env.local as BETTER_AUTH_SECRET
npm run db:migrate
npm run db:seed
npm run set-pin               # your email and a 6-digit PIN
npm run dev
```

Open http://localhost:3300 and sign in.

To put it online, use any host that runs Next.js, with a Postgres database. Set the variables of `.env.example` there, with
the https address of the app in `BETTER_AUTH_URL`, and run `db:migrate` and `set-pin` against that database.

## Sign-in

There is one account and no sign-up. A 6-digit PIN is short, so at most 10 wrong PINs an hour are allowed, from all
addresses together. Someone who keeps trying can therefore block new sign-ins; `npm run set-pin` lifts the block and signs
out every device. Use a PIN that opens nothing else.

## Find lyrics

The button asks [LRCLIB](https://lrclib.net) for the words of a song, only when you tap it. The title and the artist are
sent, nothing else about you or your songs. If you change the app, put your own name and address in `USER_AGENT` in `src/lib/lrclib.ts`.

## Tests

| Command | What it checks |
|---|---|
| `npm run test:unit` | Chords, shapes, the song text, import and the other sums |
| `npm run e2e` | The app in a browser, at phone, tablet and wide size |
| `npm run typecheck`, `npm run lint` | Types and code style |

The browser tests need their own database, once: `docker exec gsa-db createdb -U gsa gsa_test`. They also need
`npx playwright install chromium` and `pdftotext` (`poppler-utils` on Debian and Ubuntu). `npm run e2e:fast` runs them in six groups side by side.

## The code

Next.js, TypeScript, Tailwind and plain Postgres. The rules of the music are in `src/lib/`, without a framework:

| File | What |
|---|---|
| `chords.ts`, `shapes.ts`, `simplify.ts` | Moving chords, where the fingers go, easier chords |
| `chordpro.ts`, `place.ts` | Reading a song and pasted text, placing a chord by a tap |
| `song-rules.ts`, `songs.ts`, `lists.ts` | What a valid song is, and reading and writing them |
| `find.ts`, `similar.ts` | Search, and songs that are alike |
| `progressions.ts`, `circle.ts`, `beat.ts` | Practice pages and the metronome |

A song is stored in a small part of the [ChordPro](https://www.chordpro.org) format: `[Am]word` puts a chord above a syllable.

## Licence

[MIT](LICENSE)
