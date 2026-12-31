import { expect, test, type Page } from "@playwright/test";
import { ASSET_SAC, mockIndexer } from "./fixtures";

const BREAKPOINTS = [
  { name: "mobile", width: 360, height: 800 },
  { name: "tablet", width: 768, height: 1024 },
  { name: "desktop", width: 1280, height: 900 },
] as const;

const PAGES = [
  { name: "asset list", path: "/", heading: "Is it backed? Check before you take it." },
  { name: "asset detail", path: `/asset/?sac=${ASSET_SAC}`, heading: "PUSD" },
  { name: "reporter directory", path: "/reporters/", heading: "Reporters" },
] as const;

async function expectNoHorizontalOverflow(page: Page): Promise<void> {
  await page.evaluate(
    () =>
      new Promise<void>((resolve) =>
        requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
      ),
  );
  const dimensions = await page.evaluate(() => ({
    viewportWidth: document.documentElement.clientWidth,
    documentWidth: document.documentElement.scrollWidth,
    bodyWidth: document.body.scrollWidth,
  }));

  expect(dimensions.documentWidth).toBeLessThanOrEqual(dimensions.viewportWidth);
  expect(dimensions.bodyWidth).toBeLessThanOrEqual(dimensions.viewportWidth);
}

test.describe("responsive layouts", () => {
  test.beforeEach(async ({ page }) => {
    await mockIndexer(page);
  });

  for (const breakpoint of BREAKPOINTS) {
    for (const responsivePage of PAGES) {
      test(`${responsivePage.name} fits at ${breakpoint.name} (${breakpoint.width}px)`, async ({
        page,
      }) => {
        await page.setViewportSize({
          width: breakpoint.width,
          height: breakpoint.height,
        });
        await page.goto(responsivePage.path);

        await expect(
          page.getByRole("heading", { level: 1, name: responsivePage.heading }),
        ).toBeVisible();
        await expectNoHorizontalOverflow(page);

        const navToggle = page.getByRole("button", { name: /^(Menu|Close) navigation$/ });
        const nav = page.locator(".nav");

        if (breakpoint.width <= 760) {
          // Phones: the header nav is behind the menu button.
          await expect(navToggle).toBeVisible();
          await expect(nav).toBeHidden();

          await navToggle.click();
          await expect(nav).toBeVisible();
          await navToggle.click();
          await expect(nav).toBeHidden();
        } else if (breakpoint.width < 960) {
          // Tablets: the header nav is laid out in full, no menu button.
          await expect(navToggle).toBeHidden();
          await expect(nav).toBeVisible();
        } else {
          // From 960px the sidebar is the navigation (#374), and globals.css
          // hides the header nav and its toggle so the two do not duplicate.
          await expect(navToggle).toBeHidden();
          await expect(nav).toBeHidden();
          await expect(page.locator(".sidebar")).toBeVisible();
        }
      });
    }
  }
});

test("asset card parts do not overlap or leave the card", async ({ page }) => {
  await mockIndexer(page);
  await page.goto("/");
  const card = page.locator(".asset-card").first();
  await expect(card.locator(".ratio")).toBeVisible();
  const box = async (selector: string) => {
    const b = await card.locator(selector).first().boundingBox();
    if (!b) throw new Error(`${selector} has no box`);
    return b;
  };
  const outer = await card.boundingBox();
  if (!outer) throw new Error("card has no box");
  const [code, ratio, status, menu] = [
    await box(".asset-code"),
    await box(".ratio"),
    await box(".asset-card-status"),
    await box(".quick-actions-trigger"),
  ];
  expect(ratio.y).toBeGreaterThanOrEqual(code.y + code.height);
  expect(menu.y).toBeGreaterThanOrEqual(status.y + status.height);
  for (const b of [code, ratio, status, menu]) {
    expect(b.x + b.width).toBeLessThanOrEqual(outer.x + outer.width);
    expect(b.y + b.height).toBeLessThanOrEqual(outer.y + outer.height);
  }
});
