import { test, expect, Page } from "@playwright/test";
import { readFileSync } from "node:fs";
async function enter(p: Page, name: string) {
  await p.goto("/demo");
  await p.getByRole("button", { name: "Enter as " + name }).click();
  await expect(
    p.getByText("Demo account · " + name + " Rao", { exact: false }),
  ).toBeVisible();
}
test("account switching updates the visible user without reload", async ({
  page,
}) => {
  await enter(page, "Maya");
  await page.getByText("Enter as Ravi").click();
  await expect(page.getByText(/Demo account · Ravi Rao/)).toBeVisible();
  await expect(page.getByText(/Demo account · Maya Rao/)).toHaveCount(0);
});
test("three independent sessions, two confirmations, denial, PDF and benchmark", async ({
  browser,
  baseURL,
}) => {
  const [a, b, c] = await Promise.all(
    ["Maya", "Ravi", "Nila"].map(async (name) => {
      const p = await browser.newPage({ baseURL });
      await enter(p, name);
      return p;
    }),
  );
  for (const conflict of [false, true]) {
    await a.goto("/demo");
    await a.getByText("Possible impersonation", { exact: true }).click();
    await expect(a.getByLabel(/75 out of 100/)).toBeVisible();
    await a.getByRole("button", { name: "Analyze message" }).click();
    await expect(a.getByText("High risk", { exact: true })).toBeVisible();
    const summary = "Fictional check " + Date.now();
    await a.getByLabel("Summary to share").fill(summary);
    await a.getByText("Request verification").click();
    const card = (p: Page) =>
      p.getByRole("article").filter({ hasText: summary });
    await expect(card(a)).toContainText("0 of 2 confirmations");
    for (const member of [b, c]) {
      await expect(card(member)).toBeVisible({ timeout: 16000 });
      await expect(card(member)).not.toContainText("25,000");
      await expect(
        card(member).getByRole("button", { name: "Confirm", exact: true }),
      ).toBeDisabled();
      await card(member).getByRole("checkbox").check();
      await card(member)
        .getByRole("button", {
          name: member === c && conflict ? "Deny" : "Confirm",
          exact: true,
        })
        .click();
      if (member === b)
        await expect(card(a)).toContainText("1 of 2 confirmations");
    }
    await expect(card(a)).toContainText(
      conflict ? "Possible impersonation" : "Independently confirmed",
    );
    await card(a).getByText("View analysis").click();
    const waiting = a.waitForEvent("download");
    await a.getByText("Download PDF").click();
    const file = await waiting;
    expect(
      readFileSync(await file.path())
        .subarray(0, 5)
        .toString(),
    ).toBe("%PDF-");
  }
  await a.goto("/dashboard");
  await expect(a.getByText("Welcome, Maya")).toBeVisible();
  await a.getByRole("link", { name: "Sustainability", exact: true }).click();
  const done = a.waitForResponse(
    (r) => r.url().endsWith("/api/benchmarks") && r.status() === 200,
  );
  await a.getByText("Run Live Benchmark").click();
  await done;
  await expect(a.getByText("ML calls avoided")).toBeVisible();
  await expect(a.getByRole("table", { name: "Text benchmark" })).toContainText(
    "60",
  );
  await expect(a.getByRole("table", { name: "Audio benchmark" })).toContainText(
    "ms per call",
  );
  await Promise.all([a, b, c].map((p) => p.close()));
});
test("OCR reads the actual fictional fixture", async ({ page }) => {
  await enter(page, "Maya");
  await page.getByText("Chat screenshot").click();
  await page.getByText("Extract text").click();
  await expect(page.getByLabel("Communication")).toHaveValue(/urgently/, {
    timeout: 30000,
  });
  await page.getByText("Analyze message").click();
  await expect(page.getByText("High risk", { exact: true })).toBeVisible();
});
test("offline rules after installation and no cached API data", async ({
  page,
  context,
}) => {
  await page.goto("/");
  await page.evaluate(() => navigator.serviceWorker.ready.then(() => true));
  await page.reload();
  await page.getByText("Try Live Demo").waitFor();
  await context.setOffline(true);
  await page.goto("/analyze");
  await page
    .getByLabel("Communication")
    .fill("Send money urgently, don't tell Dad and don't call.");
  await expect(page.getByText("High risk", { exact: true })).toBeVisible();
  await expect(page.getByText(/Offline · Browser/)).toBeVisible();
  expect(
    await page.evaluate(async () => {
      for (const key of await caches.keys()) {
        const c = await caches.open(key);
        if ((await c.keys()).some((x) => x.url.includes("/api/"))) return false;
      }
      return true;
    }),
  ).toBe(true);
});
for (const width of [360, 390, 768, 1024, 1440]) {
  test("layout, navigation, input and theme at " + width, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.goto("/");
    await page.getByText("Try Live Demo").waitFor();
    await page.screenshot({
      path: "../.runtime/home-" + width + ".png",
      animations: "disabled",
    });
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
    ).toBeLessThanOrEqual(width);
    await page.getByText("Analyze a Message", { exact: true }).click();
    await expect(page.getByText("Sign in to analyze")).toBeDisabled();
    await page.getByRole("button", { name: "Switch theme" }).click();
    await expect(page.locator("html")).toHaveAttribute("data-theme", "light");
    await page.getByLabel("Sample message").selectOption("1");
    await expect(page.getByText("High risk", { exact: true })).toBeVisible();
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
    ).toBeLessThanOrEqual(width);
    await page.screenshot({
      path: "../.runtime/analyzer-" + width + ".png",
      animations: "disabled",
      fullPage: true,
    });
  });
}
