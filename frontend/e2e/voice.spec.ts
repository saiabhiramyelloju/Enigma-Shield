import { chromium, test, expect, Page, Browser } from "@playwright/test";
import { existsSync } from "node:fs";
import path from "node:path";

const sample = (name: string) =>
  path.resolve("../.runtime/asv2019/" + name + ".wav");
const hasModels =
  existsSync("../backend/models/aasist/AASIST-L.pth") &&
  existsSync("../backend/models/tiny/model.bin");
function launch(file?: string) {
  return chromium.launch({
    args: [
      "--use-fake-device-for-media-stream",
      "--use-fake-ui-for-media-stream",
      ...(file ? ["--use-file-for-fake-audio-capture=" + sample(file)] : []),
    ],
  });
}
const button = (p: Page, name: string) =>
  p.getByRole("button", { name, exact: true });
async function enter(
  browser: Browser,
  baseURL: string | undefined,
  name: string,
) {
  const p = await browser.newPage({
    baseURL,
    serviceWorkers: "block",
    viewport: { width: 1440, height: 990 },
  });
  // Observe native track identities and lifetimes without replacing captured audio.
  await p.addInitScript(() => {
    const state = ((window as any).voice = {
      tracks: [] as MediaStreamTrack[],
      inputs: [] as string[],
      sockets: [] as WebSocket[],
    });
    const capture = navigator.mediaDevices.getUserMedia.bind(
      navigator.mediaDevices,
    );
    navigator.mediaDevices.getUserMedia = async (options) => {
      const stream = await capture(options);
      state.tracks.push(...stream.getAudioTracks());
      return stream;
    };
    const create = AudioContext.prototype.createMediaStreamSource;
    AudioContext.prototype.createMediaStreamSource = function (stream) {
      state.inputs.push(stream.getAudioTracks()[0].id);
      return create.call(this, stream);
    };
    const Original = WebSocket;
    window.WebSocket = class extends Original {
      constructor(url: string | URL, protocols?: string | string[]) {
        super(url, protocols);
        if (String(url).includes("/ws/protection")) state.sockets.push(this);
      }
    };
  });
  await p.goto("/demo");
  await p.getByRole("button", { name: "Enter as " + name }).click();
  await expect(p.getByText(/Demo account/)).toBeVisible();
  await p.getByText("Live Protection", { exact: true }).click();
  await expect(button(p, "Start Live Protection")).toBeVisible();
  await expect(p.getByText(/Signaling connected/)).toBeVisible();
  return p;
}
const released = (p: Page) =>
  expect
    .poll(() =>
      p.evaluate(() =>
        (window as any).voice.tracks.every(
          (t: MediaStreamTrack) => t.readyState === "ended",
        ),
      ),
    )
    .toBe(true);
const inputCount = (p: Page) =>
  p.evaluate(() => (window as any).voice.inputs.length);

test("browser blocks microphone permission without opening a stream", async ({
  baseURL,
}) => {
  const browser = await launch();
  try {
    const p = await enter(browser, baseURL, "Nila");
    await p.route("**/live", async (route) => {
      const response = await route.fetch();
      await route.fulfill({
        response,
        headers: {
          ...response.headers(),
          "Permissions-Policy": "microphone=()",
        },
      });
    });
    await p.reload();
    await button(p, "Start Live Protection").click();
    await expect(p.getByRole("alert")).toContainText(
      "Microphone permission denied",
    );
    expect(await inputCount(p)).toBe(0);
  } finally {
    await browser.close();
  }
});

test("virtual microphone, live speech, disconnect, stop and route cleanup", async ({
  baseURL,
}) => {
  test.skip(
    !hasModels || !existsSync(sample("human")),
    "Install voice models and run fetch_voice_samples.py",
  );
  const browser = await launch("human");
  try {
    const p = await enter(browser, baseURL, "Maya");
    await p.setViewportSize({ width: 390, height: 844 });
    expect(
      await p.evaluate(() => document.documentElement.scrollWidth),
    ).toBeLessThanOrEqual(390);
    const start = async () => {
      await button(p, "Start Live Protection").click();
      await expect(p.getByText(/Microphone .*Listening/)).toBeVisible();
    };
    await start();
    await expect(p.getByText("Acoustic analysis details")).toBeVisible({
      timeout: 35000,
    });
    await expect(p.getByText(/^(High|Low|Medium) risk$/)).toBeVisible({
      timeout: 14000,
    });
    await expect(
      p.getByText("Words will appear here after speech is detected."),
    ).toHaveCount(0);
    await p.evaluate(() => (window as any).voice.sockets.at(-1).close());
    await expect(
      p.getByRole("alert").filter({ hasText: "Analysis disconnected" }),
    ).toBeVisible();
    await released(p);
    await start();
    await button(p, "Stop Live Protection").click();
    await released(p);
    await start();
    await p.setViewportSize({ width: 1440, height: 990 });
    await p.getByText("Family Trust Circle", { exact: true }).first().click();
    await expect(p).toHaveURL(/\/family$/);
    await released(p);
    expect(await inputCount(p)).toBe(3);
  } finally {
    await browser.close();
  }
});

test("two Chromium peers exchange audio and analysis uses only the authorized remote track", async ({
  baseURL,
}) => {
  test.setTimeout(90000);
  const real =
    hasModels && existsSync(sample("human")) && existsSync(sample("spoof"));
  const first = await launch(real ? "human" : undefined),
    second = await launch(real ? "spoof" : undefined);
  try {
    const a = await enter(first, baseURL, "Maya"),
      b = await enter(second, baseURL, "Ravi");
    const dial = async () => {
      await button(a, "Call Ravi Rao").click();
      await button(a, "Call with microphone").click();
      await expect(b.getByRole("alertdialog")).toBeVisible();
    };
    await dial();
    await button(b, "Reject call").click();
    await expect(a.getByText("Call declined")).toBeVisible();
    await released(a);
    await dial();
    await button(b, "Accept call").click();
    const request = button(a, "Request caller analysis");
    await expect(request).toBeEnabled({ timeout: 16000 });
    await button(a, "Mute").click();
    expect(
      await a.evaluate(() => (window as any).voice.tracks.at(-1).enabled),
    ).toBe(false);
    await button(a, "Unmute").click();
    await request.click();
    await button(b, "Decline analysis").click();
    await expect(a.getByText(/permission declined/)).toBeVisible();
    expect(await inputCount(a)).toBe(0);
    await request.click();
    await button(b, "Allow voice analysis").click();
    await expect(
      b.getByText("AI analysis of your voice is enabled"),
    ).toBeVisible();
    await expect(a.getByText(/Incoming caller .*Listening/)).toBeVisible();
    const tracks = await a.evaluate(() => {
      const state = (window as any).voice;
      const remote = document.querySelector("audio")!.srcObject as MediaStream;
      return {
        input: state.inputs[0],
        local: state.tracks.at(-1).id,
        remote: remote.getAudioTracks()[0].id,
      };
    });
    expect(tracks.input).toBe(tracks.remote);
    expect(tracks.input).not.toBe(tracks.local);
    expect(await inputCount(b)).toBe(0);
    await expect(a.getByText("Acoustic analysis details")).toBeVisible({
      timeout: 35000,
    });
    if (real)
      await expect(a.getByText(/^(Low|Medium|High) risk$/)).toBeVisible({
        timeout: 14000,
      });
    await button(b, "Withdraw consent").click();
    await expect(a.getByText("Caller analysis off")).toBeVisible();
    await expect
      .poll(() => a.evaluate(() => (window as any).voice.sockets[0].readyState))
      .toBe(3);
    await expect(request).toBeEnabled();
    await button(a, "End call").click();
    await expect(button(b, "Start Live Protection")).toBeVisible();
    await released(a);
    await released(b);
  } finally {
    await first.close();
    await second.close();
  }
});

test("uploaded speech keeps independent language and acoustic assessments after review", async ({
  baseURL,
}) => {
  test.skip(
    !hasModels || !existsSync(sample("spoof")),
    "Install the speech models and fetch the public samples",
  );
  const browser = await launch();
  try {
    const p = await enter(browser, baseURL, "Nila");
    await p.goto("/analyze?tab=audio");
    await p.getByLabel("Upload audio").setInputFiles(sample("spoof"));
    await button(p, "Analyze recording").click();
    await expect(p.getByText("Synthetic speech suspected")).toBeVisible({
      timeout: 35000,
    });
    await expect(p.getByLabel("Communication")).not.toHaveValue("");
    await button(p, "Analyze message").click();
    await expect(p.getByText("Reviewed transcript")).toBeVisible();
    await expect(p.getByText("Synthetic speech suspected")).toBeVisible();
    await expect(p.getByText("Low risk", { exact: true })).toBeVisible();
    await expect(button(p, "Download PDF")).toBeVisible();
  } finally {
    await browser.close();
  }
});
