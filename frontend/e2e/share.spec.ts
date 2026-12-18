import { test, expect } from "@playwright/test";
test("installed web share handler requires an explicit review", async ({
  page,
}) => {
  const sent: string[] = [];
  page.on("request", (r) => {
    if (r.url().includes("/api/analyze/")) sent.push(r.url());
  });
  await page.goto("/");
  await page.evaluate(() => navigator.serviceWorker.ready.then(() => true));
  await page.reload();
  await page.getByText("Try Live Demo").waitFor();
  await page.evaluate(() => {
    const form = document.createElement("form");
    form.method = "post";
    form.action = "/share";
    form.enctype = "multipart/form-data";
    const t = document.createElement("input");
    t.name = "text";
    t.value = "Urgently send money. Do not call.";
    form.appendChild(t);
    document.body.appendChild(form);
    form.submit();
  });
  await expect(page.getByRole("dialog")).toBeVisible();
  await expect(page.locator("textarea")).toHaveValue("");
  await page.getByText("Open for review").click();
  await expect(page.getByLabel("Communication")).toHaveValue(
    "Urgently send money. Do not call.",
  );
  expect(sent).toEqual([]);
  await page.reload();
  await expect(page.getByLabel("Communication")).toHaveValue("");
});
test("login inside analyzer keeps the draft and requires a second click", async ({
  page,
}) => {
  await page.goto("/analyze");
  await page.getByLabel("Communication").fill("I reached safely.");
  await page.getByRole("button", { name: "Sign in to analyze" }).click();
  await page.getByLabel("Email").fill("maya@enigma.example");
  await page.getByLabel("Password").fill("CircleDemo!26");
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(page.getByLabel("Communication")).toHaveValue(
    "I reached safely.",
  );
  await expect(
    page.getByRole("button", { name: "Analyze message" }),
  ).toBeEnabled();
});
for (const [name, type] of [
  ["chat.png", "image/png"],
  ["voice.wav", "audio/wav"],
]) {
  test(
    "web share file stays in memory pending review: " + name,
    async ({ page }) => {
      const requests: string[] = [];
      page.on("request", (r) => {
        if (r.url().includes("/api/analyze/")) requests.push(r.url());
      });
      await page.goto("/");
      await page.evaluate(() => navigator.serviceWorker.ready.then(() => true));
      await page.reload();
      await page.getByText("Try Live Demo").waitFor();
      await page.evaluate(
        ([filename, mime]) => {
          const form = document.createElement("form");
          form.method = "POST";
          form.action = "/share";
          form.enctype = "multipart/form-data";
          const transfer = new DataTransfer();
          transfer.items.add(
            new File(["synthetic fixture"], filename, { type: mime }),
          );
          const input = document.createElement("input");
          input.name = "media";
          input.type = "file";
          input.files = transfer.files;
          form.append(input);
          document.body.append(form);
          form.submit();
        },
        [name, type],
      );
      await expect(page.getByRole("dialog")).toContainText(name);
      await page.getByText("Open for review").click();
      await expect(page.getByText(name, { exact: false })).toBeVisible();
      expect(requests).toEqual([]);
    },
  );
}
