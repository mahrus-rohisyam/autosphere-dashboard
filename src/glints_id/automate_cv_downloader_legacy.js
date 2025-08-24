/**
 * automate_cv_downloader.js
 *
 * Encapsulates logic for opening candidate chat drawer, checking for CV,
 * downloading the CV if present, and closing the drawer safely.
 *
 * Designed to be reusable in Playwright workflows.
 */

const fs = require("fs");
const path = require("path");

/**
 * Returns current date in YYYYMMDD format
 */
function getCurrentDate() {
  const d = new Date();
  return `${d.getFullYear()}${String(d.getMonth() + 1).padStart(
    2,
    "0"
  )}${String(d.getDate()).padStart(2, "0")}`;
}

/**
 * Creates directory for saving CVs
 * @param {string} candidateName
 * @returns {string} full save directory path
 */
function createSaveDir(candidateName) {
  const baseDir = path.join(
    __dirname,
    "public",
    "cvs",
    `cv_generated_${getCurrentDate()}`,
    candidateName.replace(/\s+/g, "_")
  );
  fs.mkdirSync(baseDir, { recursive: true });
  return baseDir;
}

/**
 * Handles opening candidate chat, detecting CV, downloading PDF, and closing chat
 * @param {import('playwright').Page} page - current Playwright page
 * @param {import('playwright').ElementHandle} row - table row element
 * @param {string} candidateName - candidate name (for folder naming)
 */

async function handleChatAndDownload(page, row, candidateName) {
  try {
    const chatButton = await row.$("button[data-cy='chat-button']");
    if (!chatButton) return null;

    await chatButton.click();
    console.log(`💬 Chat opened for ${candidateName}`);

    // Wait for drawer to be active (aria-hidden=false)
    const drawer = page.locator(
      "div[data-testid='drawer-container'][aria-hidden='false']"
    );
    await drawer.waitFor({ timeout: 5000 });

    // Small wait to ensure buttons render
    await page.waitForTimeout(500);

    // Click Terima button if exists
    const terimaButton = drawer.locator('button:has-text("Terima")');
    if (await terimaButton.isVisible({ timeout: 3000 }).catch(() => false)) {
      await terimaButton.click();
      console.log(`✔️ Terima button clicked for ${candidateName}`);
    } else {
      console.log(`ℹ️ Terima button not found for ${candidateName}`);
      // Close drawer before returning
      const closeBtn = drawer.locator("svg.sc-eiQriw");
      if (await closeBtn.isVisible().catch(() => false)) await closeBtn.click();
      return null;
    }

    // Wait for Lihat CV button to appear
    const lihatCvButton = drawer.locator('button:has-text("Lihat CV")');
    await lihatCvButton.waitFor({ state: "visible", timeout: 5000 });
    await lihatCvButton.click();
    console.log(`📄 Lihat CV clicked for ${candidateName}`);

    // Wait for new page/tab with CV
    const [cvPage] = await Promise.all([page.context().waitForEvent("page")]);
    await cvPage.waitForLoadState("networkidle");

    const url = cvPage.url();
    if (!url.includes("https://assets.glints.com/resume/")) {
      console.warn(`⚠️ Unexpected CV URL for ${candidateName}: ${url}`);
      await cvPage.close();
      return null;
    }

    // Prepare folder
    const folderPath = path.join(
      __dirname,
      "public",
      `cvs/cv_generated_${new Date().toISOString().split("T")[0]}`
    );
    if (!fs.existsSync(folderPath))
      fs.mkdirSync(folderPath, { recursive: true });

    const fileName = `${candidateName.replace(/\s+/g, "_")}.pdf`;
    const filePath = path.join(folderPath, fileName);

    // Trigger download
    const download = await cvPage.waitForEvent("download");
    await download.saveAs(filePath);
    console.log(`✅ CV downloaded for ${candidateName}: ${filePath}`);

    await cvPage.close();
    console.log(`❌ CV tab closed for ${candidateName}`);

    // Close chat drawer
    const closeButton = drawer.locator("svg.sc-eiQriw");
    if (await closeButton.isVisible().catch(() => false))
      await closeButton.click();
    console.log(`❌ Chat closed for ${candidateName}`);

    return filePath;
  } catch (err) {
    console.error(
      `⚠️ Error handling chat/download for ${candidateName}:`,
      err.message
    );
    return null;
  }
}

module.exports = { handleChatAndDownload };

/**
 * Closes chat drawer if visible
 * @param {import('playwright').Locator} drawer
 */
async function closeDrawer(drawer) {
  try {
    const closeButton = drawer.locator("svg.sc-eiQriw");
    if (await closeButton.isVisible().catch(() => false)) {
      await closeButton.click();
      await drawer.waitFor({ state: "hidden", timeout: 3000 }).catch(() => {});
    }
    await new Promise((res) => setTimeout(res, 400));
  } catch (e) {
    console.warn("⚠️ Failed to close drawer:", e.message);
  }
}

// Export for reuse in scraper
module.exports = {
  handleChatAndDownload,
  getCurrentDate,
  createSaveDir,
};
