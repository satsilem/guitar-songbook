import { readFileSync } from "node:fs";
import { expect, test, type BrowserContext, type Page } from "@playwright/test";
import { makeList, script, songId, sql } from "./db.ts";
import { EMAIL, LRCLIB, ORIGIN, PIN_FILE } from "./env.ts";

test.describe.configure({ mode: "serial" });
test.use({ storageState: { cookies: [], origins: [] } });

const DAY = 86_400_000;
let pin = "";
test.beforeAll(async () => {
  pin = readFileSync(PIN_FILE, "utf8");
});
test.beforeEach(async () => {
  await sql('TRUNCATE "rateLimit", sign_in_tries');
});

async function signIn(page: Page, secret: string) {
  await page.goto("/sign-in");
  await page.getByLabel("Email").fill(EMAIL);
  await page.getByLabel("6-digit PIN").fill(secret);
  await page.getByRole("button", { name: "Sign in" }).click();
}

async function refused(context: BrowserContext, path: string) {
  const page = await context.newPage();
  await page.goto(path);
  await expect(page, path).toHaveURL(`${ORIGIN}/sign-in`);
  await page.close();
}

test("no page opens without a real session", async ({ context }) => {
  const id = await songId("Danny Boy");
  const list = await makeList("Secret", ["Danny Boy"]);
  const paths = ["/", "/songs", "/songs/new", "/songs/import", `/songs/${id}`, `/songs/${id}/edit`, "/lists", `/lists/${list}`, `/lists/${list}/songs/${id}`];
  const sheets = [`/songs/${id}/print`, `/lists/${list}/print`, `/lists/${list}/songs/${id}/print`];
  paths.push(...sheets, "/progressions", "/progressions/andalusian", "/circle");
  for (const path of paths) await refused(context, path);
  expect((await context.request.get("/songs/export", { maxRedirects: 0 })).status()).toBe(307);
  await context.addCookies(
    ["gsa.session_token", "__Secure-gsa.session_token"].map((name) => ({
      name, value: "forged.forged", domain: "localhost", path: "/", secure: name.startsWith("__"),
    })),
  );
  for (const path of paths) await refused(context, path);
  // The title of a page is made beside the page, before it can send the visitor away.
  for (const path of [...sheets, "/progressions/andalusian"]) {
    const answer = await (await context.request.get(path, { maxRedirects: 0 })).text();
    expect(answer, path).not.toMatch(/Danny Boy|Greensleeves|Secret|glen/);
  }
  const download = await context.request.get("/songs/export");
  expect(download.status()).toBe(401);
  expect(await download.text()).toBe("Signed out");
});

test("an action request without a session gets no page", async ({ request }) => {
  const response = await request.post(`/songs/${await songId("Danny Boy")}`, {
    headers: { Origin: ORIGIN, "next-action": "00".repeat(21) },
    data: "[]",
    maxRedirects: 0,
  });
  expect(await response.text()).not.toContain("glen");
});

test("no sign-up", async ({ request }) => {
  const response = await request.post("/api/auth/sign-up/email", {
    headers: { Origin: ORIGIN },
    data: { email: "other@example.test", password: "a-long-enough-password", name: "Other" },
  });
  expect(response.ok()).toBe(false);
  expect(await sql('SELECT email FROM "user"')).toEqual([{ email: EMAIL }]);
});

test("a wrong PIN is refused, the right one lasts 30 days and renews with use", async ({ page, context }) => {
  await signIn(page, "000001");
  await expect(page.getByText("Wrong email or PIN.")).toBeVisible();
  await signIn(page, pin);
  await expect(page).toHaveURL(/\/songs$/);

  const newest = async () =>
    (await sql('SELECT id, "expiresAt" FROM "session" ORDER BY "createdAt" DESC LIMIT 1'))[0];
  const session = await newest();
  const days = (date: Date) => (date.getTime() - Date.now()) / DAY;
  expect(days(session.expiresAt)).toBeGreaterThan(29);
  expect(days(session.expiresAt)).toBeLessThanOrEqual(30);

  // As if signed in 10 days ago: opening a song brings it back to 30.
  await sql(`UPDATE "session" SET "expiresAt" = now() + interval '20 days', "updatedAt" = now() - interval '10 days' WHERE id = $1`, [session.id]);
  await page.goto(`/songs/${await songId("Danny Boy")}`);
  await expect.poll(async () => days((await newest()).expiresAt)).toBeGreaterThan(29);
  const cookie = (await context.cookies()).find(({ name }) => name.endsWith("gsa.session_token"))!;
  expect(cookie.httpOnly).toBe(true);
  expect(cookie.secure).toBe(true);
  expect(days(new Date(cookie.expires * 1000))).toBeGreaterThan(29);
});

test("signing out ends the session on the server", async ({ page, context }) => {
  await signIn(page, pin);
  await expect(page).toHaveURL(/\/songs$/);
  const old = await context.cookies();
  await page.getByRole("button", { name: "Sign out" }).click();
  await expect(page).toHaveURL(/\/sign-in$/);
  await context.addCookies(old);
  await refused(context, "/songs");
});

test("a new PIN signs every device out, and an action without a session does nothing", async ({ page, context }) => {
  await signIn(page, pin);
  await expect(page).toHaveURL(/\/songs$/);
  const id = await songId("Danny Boy");
  await page.goto(`/songs/${id}`);
  const editing = await context.newPage();
  await editing.goto(`/songs/${id}/edit`);
  const deleting = await context.newPage();
  await deleting.goto(`/songs/${id}/edit`);
  const importing = await context.newPage();
  await importing.goto("/songs/import");
  const chooseFile = async () => {
    const [song] = (await (await context.request.get("/songs/export")).json()).songs;
    const songs = [{ ...song, id: "44444444-4444-4444-8444-444444444444", title: "Without a session" }];
    const buffer = Buffer.from(JSON.stringify({ version: 1, songs }));
    await importing.getByLabel("Export file").setInputFiles({ name: "a.json", mimeType: "application/json", buffer });
  };
  await chooseFile();
  await expect(importing.getByText("1 new, will be added")).toBeVisible();
  const list = await makeList("Signed out", ["Danny Boy", "Silent Night"]);
  // Each presses one button after the sign-out and ends at the sign-in page.
  const presses = ["Move Danny Boy down", "Take Danny Boy out", "Add Greensleeves", "Delete list"];
  const onList = await Promise.all(presses.map(async (button) => {
    const open = await context.newPage();
    await open.goto(`/lists/${list}`);
    return { open, button };
  }));
  const sheets = await Promise.all(["Choose lists", "Find"].map(async (button) => {
    const open = await context.newPage();
    await open.goto(`/songs/${id}`);
    return { open, button };
  }));
  const switching = await context.newPage();
  await switching.goto(`/songs/${await songId("Greensleeves")}`);
  await switching.getByRole("button", { name: "More" }).click();
  await switching.getByRole("button", { name: "Choose lists" }).click();
  await expect(switching.getByRole("switch", { name: "Signed out" })).toBeVisible();
  const renaming = await context.newPage();
  await renaming.goto(`/lists/${list}`);
  const listNow = () => sql("SELECT name, song_id, position FROM lists JOIN list_songs ON list_id = lists.id WHERE lists.id = $1 ORDER BY position", [list]);
  const listBefore = await listNow();
  const next = pin.replace(/^48/, "73");
  expect(script("set-pin.mts", `${next}\n${next}\n`)).toMatch(/Signed out \d+ session/);

  // The pages are still open: nothing they send may reach the database.
  const before = (await sql("SELECT play_transpose FROM songs WHERE id = $1", [id]))[0].play_transpose;
  await page.getByRole("button", { name: "Key up" }).click();
  await expect(page).toHaveURL(/\/sign-in$/);
  expect((await sql("SELECT play_transpose FROM songs WHERE id = $1", [id]))[0].play_transpose).toBe(before);

  for (const { open, button } of onList) {
    if (button === "Delete list") await open.getByRole("button", { name: "Delete", exact: true }).click();
    await open.getByRole("button", { name: button }).click();
    await expect(open, button).toHaveURL(/\/sign-in$/);
  }
  for (const { open, button } of sheets) {
    await open.getByRole("button", { name: "More" }).click();
    await open.getByRole("button", { name: button }).click();
    await expect(open, button).toHaveURL(/\/sign-in$/);
  }
  await switching.getByRole("switch", { name: "Signed out" }).click();
  await expect(switching).toHaveURL(/\/sign-in$/);
  await renaming.getByText("Name and note").click();
  await renaming.getByLabel("Name", { exact: true }).fill("Renamed");
  await renaming.getByRole("button", { name: "Save" }).click();
  await expect(renaming.getByText("You are signed out.")).toBeVisible();
  expect(listBefore).toHaveLength(2);
  expect(await listNow()).toEqual(listBefore);

  await editing.getByLabel("Title").fill("Changed without a session");
  await editing.getByRole("button", { name: "Save song" }).click();
  await expect(editing.getByText("You are signed out.")).toBeVisible();
  await expect(editing.getByLabel("Title")).toHaveValue("Changed without a session");
  await editing.getByRole("button", { name: "Find lyrics" }).click();
  await expect(editing.getByText("You are signed out. Sign in in another tab, then search again.")).toBeVisible();
  expect(await (await fetch(`${LRCLIB}/seen`)).text()).not.toContain("Changed without a session");
  await deleting.getByRole("button", { name: "Delete", exact: true }).click();
  await deleting.getByRole("button", { name: "Delete song" }).click();
  await expect(deleting).toHaveURL(/\/sign-in$/);
  expect(await songId("Danny Boy")).toBe(id);
  await importing.getByRole("button", { name: "Import", exact: true }).click();
  await expect(importing.getByText("You are signed out.")).toBeVisible();
  expect(await sql("SELECT 1 FROM songs WHERE title = 'Without a session'")).toEqual([]);
  await refused(context, "/songs");
});

test("the sixth try in a minute from one address is blocked", async ({ page }) => {
  for (let i = 0; i < 5; i++) {
    await signIn(page, "000001");
    await expect(page.getByText("Wrong email or PIN.")).toBeVisible();
  }
  await signIn(page, "000001");
  await expect(page.getByText("Too many tries.")).toBeVisible();
});

test("ten wrong PINs in an hour, from any addresses, block even the right one", async ({ request, page }) => {
  const fresh = "904618";
  script("set-pin.mts", `${fresh}\n${fresh}\n`);
  let address = 0;
  const attempt = async (secret: string) => {
    const response = await request.post("/api/auth/sign-in/email", {
      headers: { Origin: ORIGIN, "X-Forwarded-For": `203.0.113.${++address}` },
      data: { email: EMAIL, password: secret },
    });
    return response.status();
  };
  // The right PIN does not use up a try.
  expect(await attempt(fresh)).toBe(200);
  expect((await sql("SELECT tries FROM sign_in_tries"))[0].tries).toBe(0);

  // Sent together, still only ten are checked.
  const results = await Promise.all(Array.from({ length: 30 }, () => attempt("000001")));
  expect(results.filter((status) => status === 401)).toHaveLength(10);
  expect(results.filter((status) => status === 429)).toHaveLength(20);
  expect(await attempt(fresh)).toBe(429);
  await signIn(page, fresh);
  await expect(page.getByText("Signing in is blocked for up to an hour.")).toBeVisible();

  // An hour later it opens again, and so it does after a new PIN.
  await sql("UPDATE sign_in_tries SET started_at = now() - interval '61 minutes'");
  expect(await attempt(fresh)).toBe(200);
  await sql("UPDATE sign_in_tries SET tries = 10, started_at = now()");
  expect(await attempt(fresh)).toBe(429);
  script("set-pin.mts", `${fresh}\n${fresh}\n`);
  expect(await attempt(fresh)).toBe(200);
});
