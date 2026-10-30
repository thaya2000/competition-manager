import fs from "node:fs";
import puppeteer, { type Browser } from "puppeteer-core";

const WINDOWS_CHROME = "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe";

async function launch(): Promise<Browser> {
  const local = process.env.CHROMIUM_EXECUTABLE_PATH || (process.platform === "win32" ? WINDOWS_CHROME : undefined);
  const onServerless = !!process.env.VERCEL || !!process.env.AWS_LAMBDA_FUNCTION_NAME;
  if (!onServerless && local && fs.existsSync(local)) {
    return puppeteer.launch({ executablePath: local, headless: true, args: ["--no-sandbox", "--font-render-hinting=none"] });
  }
  const { default: chromium } = await import("@sparticuz/chromium");
  return puppeteer.launch({
    args: [...chromium.args, "--font-render-hinting=none"],
    executablePath: await chromium.executablePath(),
    headless: true,
  });
}

export function defaultOrigin() {
  if (process.env.APP_URL) return process.env.APP_URL.replace(/\/$/, "");
  if (process.env.VERCEL_URL) return `https://${process.env.VERCEL_URL}`;
  return "http://localhost:3000";
}

export type RenderPdfInput = {
  /** Print path with query, e.g. "/print/marksheets?scope=round&id=...". The token must be signed for this path. */
  path: string;
  token: string;
  /** Origin the app is reachable at from the server itself. Defaults to APP_URL / VERCEL_URL / localhost:3000. */
  origin?: string;
  /** Time budget for the page to load, ms. */
  timeoutMs?: number;
};

/** Opens a /print page in headless Chromium and returns it as a PDF (the page's @page CSS decides size). */
export async function renderPdf({ path, token, origin, timeoutMs = 45_000 }: RenderPdfInput): Promise<Buffer> {
  const url = new URL(path, origin ?? defaultOrigin());
  url.searchParams.set("token", token);
  url.searchParams.set("bare", "1");
  const browser = await launch();
  try {
    const page = await browser.newPage();
    await page.emulateMediaFeatures([{ name: "prefers-color-scheme", value: "light" }]);
    const res = await page.goto(url.toString(), { waitUntil: "networkidle0", timeout: timeoutMs });
    if (!res || !res.ok()) throw new Error(`Print page responded ${res?.status() ?? "no response"}`);
    await page.evaluate(() => document.fonts.ready.then(() => undefined));
    await page.emulateMediaType("print");
    const pdf = await page.pdf({ printBackground: true, preferCSSPageSize: true });
    return Buffer.from(pdf);
  } finally {
    await browser.close();
  }
}
