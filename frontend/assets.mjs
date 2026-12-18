import { chromium } from "playwright";
import { readFileSync } from "node:fs";
const browser = await chromium.launch();
const page = await browser.newPage();
const svg = readFileSync("public/icons/mark.svg", "utf8");
for (const size of [192, 512]) {
  await page.setViewportSize({ width: size, height: size });
  await page.setContent(
    "<style>body{background:#070b0a;display:grid;place-items:center;margin:0;height:100vh}svg{width:68%;height:auto}</style>" +
      svg,
  );
  await page.screenshot({ path: "public/icons/" + size + ".png" });
}
await page.setViewportSize({ width: 880, height: 512 });
await page.setContent(
  `<style>body{margin:0;background:#e3f0ea;font:30px Arial;color:#092721}header{background:#103d32;color:white;padding:26px 50px;font-size:26px}div{padding:35px;background:white;width:630px;border-radius:20px;margin:32px;line-height:1.55}small{font-size:21px;color:#477065;margin-left:60px}</style><header>Unknown number</header><div>Amma, I met with an accident.<br>I urgently need 25000 rupees.<br>Please don't tell Dad and don't call anyone.<br>I'm using my friend's phone.</div><small>Fictional conversation</small>`,
);
await page.screenshot({ path: "public/sample.png" });
await browser.close();
