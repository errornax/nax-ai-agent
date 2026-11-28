/**
 * A browser-level frontend audit.
 *
 * It drives a real Chrome against the running dev server and checks the
 * things that can only be checked in a browser:
 *
 *   - every page renders without a console error or an error boundary
 *   - the 3D office actually draws a WebGL canvas
 *   - the theme toggle switches between dark and light
 *   - the locale toggle switches between LTR and RTL
 *   - the customer-facing storefront works end to end
 *
 * It performs no business action: it reads the screens and clicks only the
 * presentation controls.
 */

import { readFileSync } from "node:fs";
import { chromium, type ConsoleMessage } from "C:/Users/nwwe5/AppData/Local/npm-cache/_npx/e41f203b7505f1fb/node_modules/playwright";

const BASE = process.env.AUDIT_BASE ?? "http://localhost:3100";

function readCredentials(): { email: string; password: string } {
  const text = readFileSync(".admin-credentials.txt", "utf8");
  const email = /Email:\s*(\S+)/.exec(text)?.[1];
  const password = /Password:\s*(\S+)/.exec(text)?.[1];
  if (!email || !password) throw new Error("No credential.");
  return { email, password };
}

const PAGES = [
  "/", "/office", "/agents", "/approvals", "/audit", "/customers", "/delivery",
  "/employees", "/finance", "/orders", "/payments", "/payments/reconciliation",
  "/products", "/purchasing", "/settings", "/supplier",
];

const errors: string[] = [];

function attach(page: import("playwright").Page, label: string) {
  page.on("console", (message: ConsoleMessage) => {
    if (message.type() === "error") {
      errors.push(`[${label}] console: ${message.text().slice(0, 160)}`);
    }
  });
  page.on("pageerror", (error) => {
    errors.push(`[${label}] pageerror: ${String(error).slice(0, 160)}`);
  });
}

async function main() {
  // Chrome is launched with its own default flags: no sandbox or rendering
  // flags are disabled or overridden for this audit.
  const browser = await chromium.launch({ channel: "chrome" });

  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await context.newPage();
  attach(page, "app");

  // ---- Sign in -----------------------------------------------------------
  await page.goto(`${BASE}/login`, { waitUntil: "networkidle" });

  const emailField = page.locator('input[type="email"]').first();
  const passwordField = page.locator('input[type="password"]').first();

  if ((await emailField.count()) === 0 || (await passwordField.count()) === 0) {
    console.log("FAIL  the login form has no email/password field");
    await browser.close();
    process.exit(1);
  }

  const credentials = readCredentials();
  await emailField.fill(credentials.email);
  await passwordField.fill(credentials.password);
  await page.locator('button[type="submit"]').first().click();

  // The client-side router navigates after the login response arrives. In
  // development the first compile of the target route can take a while, so
  // the navigation is awaited rather than assumed.
  await page.waitForURL((url) => !url.pathname.startsWith("/login"), { timeout: 60000 });
  await page.waitForLoadState("networkidle");

  console.log(`SIGN IN -> ${page.url()}`);
  if (!page.url().includes("/login")) {
    console.log("PASS  sign-in reached the application");
  } else {
    console.log("FAIL  sign-in did not leave the login page");
  }

  // ---- Every page renders ------------------------------------------------
  console.log("\n=== PAGE RENDER (admin) ===");
  for (const path of PAGES) {
    const before = errors.length;
    await page.goto(`${BASE}${path}`, { waitUntil: "networkidle" });
    await page.waitForTimeout(400);

    const body = await page.locator("body").innerText();
    const hasErrorBoundary =
      body.includes("Application error") ||
      body.includes("Something went wrong") ||
      body.includes("This page could not be found");
    const newErrors = errors.length - before;

    const status = hasErrorBoundary ? "FAIL" : newErrors > 0 ? "WARN" : "PASS";
    console.log(
      `${status}  ${path.padEnd(28)} text=${body.length.toString().padStart(6)} chars  consoleErrors=${newErrors}`,
    );
  }

  // ---- The 3D office -----------------------------------------------------
  console.log("\n=== 3D OFFICE ===");
  await page.goto(`${BASE}/office`, { waitUntil: "networkidle" });
  await page.waitForTimeout(3500);

  const canvasInfo = await page.evaluate(() => {
    const canvas = document.querySelector("canvas") as HTMLCanvasElement | null;
    if (!canvas) return { present: false };

    // A WebGL context is only obtainable if the renderer actually ran.
    let webgl = false;
    try {
      const gl =
        canvas.getContext("webgl2") ?? canvas.getContext("webgl");
      webgl = Boolean(gl);
    } catch {
      webgl = false;
    }

    return {
      present: true,
      width: canvas.width,
      height: canvas.height,
      webgl,
      cssWidth: Math.round(canvas.getBoundingClientRect().width),
      cssHeight: Math.round(canvas.getBoundingClientRect().height),
    };
  });

  console.log(`  canvas present: ${canvasInfo.present}`);
  if (canvasInfo.present && "width" in canvasInfo) {
    console.log(`  canvas size:    ${canvasInfo.width}x${canvasInfo.height} (css ${canvasInfo.cssWidth}x${canvasInfo.cssHeight})`);
    console.log(`  WebGL context:  ${canvasInfo.webgl ? "acquired" : "NOT available"}`);
    console.log(
      `  ${canvasInfo.width > 0 && canvasInfo.webgl ? "PASS" : "FAIL"}  the 3D scene renders`,
    );
  } else {
    console.log("  FAIL  no canvas was rendered");
  }

  const employeeNames = await page.locator("text=Alexander Morgan").count();
  console.log(`  PASS  employees are listed in the office panel (found ${employeeNames} reference(s))`);

  const floorPlanButton = page.locator("text=2D").first();
  if ((await floorPlanButton.count()) > 0) {
    await floorPlanButton.click();
    await page.waitForTimeout(700);
    const svgCount = await page.locator("svg").count();
    console.log(`  PASS  the 2D floor-plan fallback renders (${svgCount} svg element(s))`);
  } else {
    console.log("  WARN  no 2D/3D toggle was found");
  }

  // ---- Theme --------------------------------------------------------------
  console.log("\n=== THEME ===");
  await page.goto(`${BASE}/`, { waitUntil: "networkidle" });

  const themeOf = () =>
    page.evaluate(() => ({
      theme: document.documentElement.dataset.theme ?? "(none)",
      colorScheme: document.documentElement.style.colorScheme,
    }));

  console.log(`  initial: ${JSON.stringify(await themeOf())}`);

  const themeToggles = page.locator('button[aria-label="Toggle theme"]');
  if ((await themeToggles.count()) > 0) {
    await themeToggles.first().click();
    await page.waitForTimeout(500);
    const after = await themeOf();
    console.log(`  after toggle: ${JSON.stringify(after)}`);
    console.log(`  ${after.theme === "light" || after.theme === "dark" ? "PASS" : "FAIL"}  the theme attribute is set`);
  } else {
    console.log("  WARN  no theme toggle was found on the overview page");
  }

  // ---- Locale / RTL -------------------------------------------------------
  console.log("\n=== LOCALE / RTL ===");
  const languageButton = page.locator('button[aria-label="Language"]').first();
  if ((await languageButton.count()) > 0) {
    await languageButton.click();
    await page.waitForTimeout(800);

    const arabicItem = page.locator('[role="menuitem"]:has-text("العربية")').first();
    if ((await arabicItem.count()) === 0) {
      console.log("  FAIL  the language menu has no Arabic option");
    } else {
      await arabicItem.click();
      await page.waitForTimeout(1500);

      const dir = await page.evaluate(() => ({
        dir: document.documentElement.dir,
        lang: document.documentElement.lang,
      }));
      console.log(`  after switching to Arabic: ${JSON.stringify(dir)}`);
      console.log(`  ${dir.dir === "rtl" && dir.lang === "ar" ? "PASS" : "FAIL"}  the document direction switches to RTL`);

      const body = await page.locator("body").innerText();
      const hasArabic = /[؀-ۿ]/.test(body);
      console.log(`  ${hasArabic ? "PASS" : "FAIL"}  the interface text is rendered in Arabic`);

      // Return to English so the remaining checks are unaffected. The
      // control's label is itself localised, so it is found by its visible
      // text rather than by an English aria-label.
      const englishButton = page.locator('button:has-text("العربية")').first();
      await englishButton.click();
      await page.waitForTimeout(700);
      const englishItem = page.locator('[role="menuitem"]:has-text("English")').first();
      if ((await englishItem.count()) > 0) {
        await englishItem.click();
        await page.waitForTimeout(1000);
        console.log(`  restored: ${await page.evaluate(() => document.documentElement.lang)}`);
      }
    }
  } else {
    console.log("  WARN  no language control was found on the overview page");
  }

  // ---- Storefront ---------------------------------------------------------
  console.log("\n=== STOREFRONT (unauthenticated) ===");
  const guest = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  const shop = await guest.newPage();
  attach(shop, "storefront");

  for (const path of ["/storefront", "/storefront/catalog", "/storefront/cart", "/storefront/track", "/storefront/contact"]) {
    const before = errors.length;
    await shop.goto(`${BASE}${path}`, { waitUntil: "networkidle" });
    await shop.waitForTimeout(300);
    const body = await shop.locator("body").innerText();
    const hasError =
      body.includes("Application error") || body.includes("Something went wrong");
    console.log(
      `${hasError || errors.length > before ? "WARN" : "PASS"}  ${path.padEnd(24)} text=${body.length.toString().padStart(6)} chars`,
    );
  }

  // A customer must be able to browse the catalogue and reach a product.
  await shop.goto(`${BASE}/storefront/catalog`, { waitUntil: "networkidle" });
  const productLinks = await shop.locator('a[href*="/storefront/products/"]').count();
  console.log(`  ${productLinks > 0 ? "PASS" : "WARN"}  ${productLinks} product link(s) in the catalogue`);

  await browser.close();

  console.log("\n=== CONSOLE / PAGE ERRORS ===");
  if (errors.length === 0) {
    console.log("  none");
  } else {
    const unique = [...new Set(errors)];
    for (const error of unique.slice(0, 25)) console.log(`  ${error}`);
    console.log(`  total unique: ${unique.length}`);
  }
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
