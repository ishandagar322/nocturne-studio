import { expect, test } from "@playwright/test";

test("editor expansion and resizing keep track lanes and lower controls reachable", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 841 });
  await page.goto("/");
  await expect(page.locator(".track-row").first()).toBeVisible();
  await expect(page.locator(".welcome-strip")).toBeVisible();

  const geometry = () =>
    page.evaluate(() => {
      const center = document.querySelector<HTMLElement>(".center-workspace")!;
      const arrangement = document.querySelector<HTMLElement>(
        ".arrangement-scroll",
      )!;
      const ruler = document.querySelector<HTMLElement>(".timeline-ruler")!;
      const panel = document.querySelector<HTMLElement>(".bottom-panel")!;
      const velocity = document.querySelector<HTMLElement>(".velocity-editor")!;
      return {
        lanes: arrangement.clientHeight - ruler.offsetHeight,
        clipped: center.scrollHeight - center.clientHeight,
        editorHeight: panel.offsetHeight,
        velocityInsideEditor:
          velocity.getBoundingClientRect().bottom <=
          panel.getBoundingClientRect().bottom + 1,
      };
    });
  await expect
    .poll(async () => (await geometry()).clipped)
    .toBeLessThanOrEqual(1);
  expect((await geometry()).lanes).toBeGreaterThanOrEqual(64);
  expect((await geometry()).velocityInsideEditor).toBe(true);

  const toggle = page.getByRole("button", { name: "Expand or reduce editor" });
  await toggle.click();
  await expect.poll(async () => (await geometry()).editorHeight).toBe(600);
  expect((await geometry()).lanes).toBeGreaterThanOrEqual(64);
  expect((await geometry()).velocityInsideEditor).toBe(true);
  const grip = (await page.locator(".panel-resizer").boundingBox())!;
  await page.mouse.move(grip.x + grip.width / 2, grip.y + grip.height / 2);
  await page.mouse.down();
  await page.mouse.move(grip.x + grip.width / 2, grip.y + grip.height / 2 + 120);
  await page.mouse.up();
  await expect.poll(async () => (await geometry()).editorHeight).toBe(480);
  // A manually enlarged pane must reduce on the first toggle, not grow again.
  await toggle.click();
  await expect.poll(async () => (await geometry()).editorHeight).toBe(325);

  // Smaller than the usable minimum for both panes: native outer scrolling
  // must replace hidden overflow, not squeeze the ruler over every lane.
  await page.setViewportSize({ width: 1272, height: 639 });
  await expect.poll(async () => (await geometry()).editorHeight).toBe(300);
  expect((await geometry()).lanes).toBeGreaterThanOrEqual(64);
  expect((await geometry()).clipped).toBeGreaterThan(0);
  const center = page.locator(".center-workspace");
  await expect(center).toHaveCSS("overflow-y", "auto");
  await center.evaluate((el) => {
    el.scrollTop = el.scrollHeight;
  });
  const visible = await page.locator(".velocity-editor").evaluate((el) => {
    const viewport = el.closest(".center-workspace")!.getBoundingClientRect();
    const rect = el.getBoundingClientRect();
    return rect.top >= viewport.top && rect.bottom <= viewport.bottom + 1;
  });
  expect(visible).toBe(true);

  // Expand is still a real action when auto-fit is already at its minimum.
  await toggle.click();
  await expect.poll(async () => (await geometry()).editorHeight).toBe(600);
  expect((await geometry()).lanes).toBeGreaterThanOrEqual(64);
  await toggle.click();
  await expect.poll(async () => (await geometry()).editorHeight).toBe(300);

  await page.setViewportSize({ width: 1440, height: 1000 });
  await expect
    .poll(async () => (await geometry()).clipped)
    .toBeLessThanOrEqual(1);
  expect((await geometry()).lanes).toBeGreaterThanOrEqual(64);
});

test("short-window library results stay reachable and scroll in both directions", async ({
  page,
}) => {
  await page.setViewportSize({ width: 853, height: 560 });
  await page.goto("/");
  const results = page.locator(".sound-list");
  await expect(results.locator(".sound-row").first()).toBeAttached();
  expect(
    await results.evaluate((el) => el.clientHeight),
  ).toBeGreaterThanOrEqual(160);
  await results.scrollIntoViewIfNeeded();
  await results.hover();
  await page.mouse.wheel(0, 300);
  await expect
    .poll(() => results.evaluate((el) => el.scrollTop))
    .toBeGreaterThan(0);
  const down = await results.evaluate((el) => el.scrollTop);
  await page.mouse.wheel(0, -200);
  await expect
    .poll(() => results.evaluate((el) => el.scrollTop))
    .toBeLessThan(down);
  await page.locator(".library").evaluate((el) => {
    el.scrollTop = 0;
  });
  await expect(
    page.getByRole("textbox", { name: "Search library" }),
  ).toBeInViewport();
});
