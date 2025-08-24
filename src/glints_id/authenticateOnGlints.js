// glintsAuth.js
require("dotenv").config({ path: ".env" });
const { chromium } = require("playwright");
const fs = require("fs");
const path = require("path");

const STORAGE_STATE = path.join(__dirname, "auth.json");
const GLINTS_LOGIN_URL = "https://employers.glints.id/login";

const { GLINT_USN, GLINT_PWD } = process.env;

/**
 * Performs login on Glints and saves session
 * @param {import('playwright').Page} page
 */
async function loginGlints(page) {
  await page.goto(GLINTS_LOGIN_URL, { waitUntil: "domcontentloaded" });
  await page.fill('input[name="email"]', GLINT_USN);
  await page.fill('input[name="password"]', GLINT_PWD);
  await Promise.all([
    page.waitForNavigation({ waitUntil: "networkidle" }),
    page.click('button[type="submit"]'),
  ]);
  console.log("✅ Login successful");

  // Save session
  await page.context().storageState({ path: STORAGE_STATE });
  console.log("💾 Session saved to", STORAGE_STATE);
}

/**
 * Returns a new authenticated context (loads session if exists, otherwise login)
 * @param {import('playwright').Browser} browser
 */
async function getContext(browser) {
  let context = null;
  if (fs.existsSync(STORAGE_STATE)) {
    context = await browser.newContext({ storageState: STORAGE_STATE });
    console.log("✅ Loaded existing session from", STORAGE_STATE);
  } else {
    context = await browser.newContext();
    const page = await context.newPage();
    await loginGlints(page);
  }
  return context;
}

module.exports = { loginGlints, getContext, STORAGE_STATE };
