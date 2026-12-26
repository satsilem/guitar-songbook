import { expect, test, type Page } from "@playwright/test";

const circle = (page: Page) => page.getByRole("group", { name: "Circle of fifths" });
const picked = (page: Page) => circle(page).locator('a[aria-current="true"]');
const chords = async (page: Page) => (await page.locator("main > ul > li").allInnerTexts()).map((text) => text.trim().split(/\s+/).slice(0, 2).join(" ")).join(", ");
const noOverflow = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth);

test("a key on the circle lights the keys that go with it and shows its chords", async ({ page }, info) => {
  await page.goto("/progressions");
  await page.getByRole("link", { name: "Circle of fifths", exact: true }).click();
  await expect(page).toHaveURL("/circle");
  await expect(picked(page)).toHaveAccessibleName("C major, no sharps or flats");
  await expect(circle(page).getByRole("link")).toHaveCount(24);
  await circle(page).getByRole("link", { name: "G major, 1 sharp" }).click();
  await expect(page).toHaveURL("/circle?key=G");
  await expect(page.getByRole("heading", { level: 2, name: "G major" })).toBeVisible();
  expect(await chords(page)).toBe("I G, IV C, V D, vi Em, ii Am, iii Bm");
  expect((await circle(page).locator("a[data-lit]").allTextContents()).sort()).toEqual(["Am", "Bm", "C", "D", "Em", "G"]);
  expect(await noOverflow(page)).toBe(true);
  await page.screenshot({ path: `.tmp/shots/circle-${info.project.name}.png`, fullPage: true });
  await circle(page).getByRole("link", { name: "C# minor, 4 sharps" }).click();
  await expect(page.getByRole("heading", { level: 2, name: "C# minor" })).toBeVisible();
  await page.reload();
  await expect(picked(page)).toHaveText("C#m");
  // However many keys were tried, it is one step back.
  await page.goBack();
  await expect(page).toHaveURL("/progressions");
  await page.goto("/circle?key=H");
  await expect(picked(page)).toHaveText("C");
});

test("the circle works from the keyboard, clockwise", async ({ page }) => {
  await page.goto("/circle");
  await page.getByRole("link", { name: "Learn" }).focus();
  await page.keyboard.press("Tab");
  await expect(picked(page)).toBeFocused();
  await page.keyboard.press("Tab");
  const next = circle(page).getByRole("link", { name: "G major" });
  await expect(next).toBeFocused();
  expect(await next.locator("path").nth(1).evaluate((path) => getComputedStyle(path).stroke)).not.toBe("none");
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL("/circle?key=G");
  await expect(picked(page)).toHaveText("G");
});

test("every key on the circle is large enough for a finger", async ({ page }) => {
  await page.goto("/circle");
  const missed = await circle(page).evaluate((svg) => {
    const box = svg.getBoundingClientRect();
    const [x, y, scale] = [box.x + box.width / 2, box.y + box.height / 2, box.width / 360];
    return [...svg.querySelectorAll("a")].flatMap((link, i) => {
      const angle = ((i % 12) * 30 - 90) * (Math.PI / 180);
      const middle = (i < 12 ? 155 : 105) * scale;
      const [cos, sin] = [Math.cos(angle), Math.sin(angle)];
      // 48 px along the radius and across it
      return [[24, 0], [-24, 0], [0, 24], [0, -24]].flatMap(([along, across]) => {
        const hit = document.elementFromPoint(x + (middle + along) * cos - across * sin, y + (middle + along) * sin + across * cos);
        return link.contains(hit) ? [] : [`${link.textContent} ${along} ${across}`];
      });
    });
  });
  expect(missed).toEqual([]);
});

test("the key goes along between the circle and the progressions", async ({ page }) => {
  await page.goto("/progressions/andalusian?key=C%23m");
  await page.getByRole("link", { name: "Circle", exact: true }).click();
  await expect(page).toHaveURL("/circle?key=C%23m");
  await page.getByRole("link", { name: "Progressions in C#m" }).click();
  await expect(page).toHaveURL("/progressions?key=C%23m");
  await expect(page.getByRole("link", { name: /^Andalusian/ })).toHaveAttribute("href", "/progressions/andalusian?key=C%23m");
  await expect(page.getByRole("link", { name: /^Fifties/ })).toHaveAttribute("href", "/progressions/fifties");
  await page.goto("/progressions?key=D");
  await expect(page.getByText("The major ones open in D.")).toBeVisible();
  await expect(page.getByRole("link", { name: /^Andalusian/ })).toHaveAttribute("href", "/progressions/andalusian");
  await page.getByRole("link", { name: /^Fifties/ }).click();
  await expect(page).toHaveURL("/progressions/fifties?key=D");
  await page.goto("/progressions?key=H");
  await expect(page.getByText("open in")).toHaveCount(0);
});
