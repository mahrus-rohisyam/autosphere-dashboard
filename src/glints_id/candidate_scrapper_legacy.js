require("dotenv").config({ path: ".env" });
const { chromium } = require("playwright");
const fs = require("fs");
const path = require("path");

const STORAGE_STATE = "auth.json";
const URL = "https://employers.glints.id/login";
const { GLINT_USN, GLINT_PWD } = process.env;

const URLtoScrap =
  "https://employers.glints.id/manage-candidates?jid=0fa89dfe-0154-4d56-936f-f0a0afdfbd1c";
const savePath = path.join(
  __dirname,
  "public",
  `candidates_${Date.now()}.json`
);

// ✅ Helper to close popup if it exists
async function closePopupIfExists(page) {
  try {
    const tutupButton = page.locator('button:has-text("Tutup")');
    if (await tutupButton.isVisible({ timeout: 2000 }).catch(() => false)) {
      await tutupButton.click();
      console.log("✅ Tutup button clicked");
    }
  } catch {
    console.log("ℹ️ No popup found");
  }
}

(async () => {
  let context, page, browser;

  try {
    browser = await chromium.launch({ headless: false });

    // Load existing session if available
    if (fs.existsSync(STORAGE_STATE)) {
      context = await browser.newContext({ storageState: STORAGE_STATE });
      page = await context.newPage();
      console.log("✅ Loaded saved session from", STORAGE_STATE);
    } else {
      // Fresh login
      context = await browser.newContext();
      page = await context.newPage();

      await page.goto(URL, { waitUntil: "domcontentloaded" });
      await page.fill('input[name="email"]', GLINT_USN);
      await page.fill('input[name="password"]', GLINT_PWD);
      await Promise.all([
        page.waitForNavigation({ waitUntil: "networkidle" }),
        page.click('button[type="submit"]'),
      ]);
      console.log("✅ Login successful");

      // Save session
      await context.storageState({ path: STORAGE_STATE });
      console.log("💾 Session saved to", STORAGE_STATE);
    }

    // Always close popup after login
    await closePopupIfExists(page);

    await page.goto(URLtoScrap, { waitUntil: "networkidle" });
    await closePopupIfExists(page);
    console.log("✅ Navigated to candidate list");

    let results = [];

    // Scrape candidate info
    async function extractRows() {
      const rows = await page.$$("tbody tr.Polaris-IndexTable__TableRow");

      for (const row of rows) {
        try {
          const candidateId = await row.$eval(
            'td input[type="checkbox"]',
            (el) => el.id
          );

          const cells = await row.$$eval("td", (tds) =>
            tds.map((td) => td.innerText.trim())
          );

          // Extract photo URL
          let photoUrl = "";
          try {
            photoUrl = await row.$eval("td img", (el) => el.src);
          } catch {}

          // Parse name/age/location/status
          let nama = "",
            usia = "",
            domisili = "",
            status = "";
          if (cells[2]) {
            const parts = cells[2]
              .split("\n")
              .map((p) => p.trim())
              .filter(Boolean);
            if (parts.length > 0) nama = parts[0];

            const usiaIndex = parts.findIndex((p) =>
              p.toLowerCase().includes("tahun")
            );
            if (usiaIndex !== -1) {
              usia = parts[usiaIndex];
              if (usiaIndex > 1) nama = parts.slice(0, usiaIndex).join(" ");
              if (parts.length > usiaIndex + 1)
                domisili = parts[usiaIndex + 1] || "";
              if (parts.length > usiaIndex + 2)
                status = parts.slice(usiaIndex + 2).join(" ");
            } else {
              if (parts.length > 1) domisili = parts[1];
              if (parts.length > 2) status = parts.slice(2).join(" ");
            }
          }

          results.push({
            candidateId,
            photoUrl,
            nama,
            usia,
            domisili,
            status,
            whatsapp: cells[3] || "",
            pengalaman: cells[4] || "",
            posisiTerakhir: cells[5] || "",
            pendidikan: cells[6] || "",
            tanggalMelamar: cells[7] || "",
            jenisKelamin: cells[8] || "",
            terakhirAktif: cells[9] || "",
            tindakan: cells[10] || "",
          });

          // --- Handle chat drawer ---
          const chatButton = await row.$("button[data-cy='chat-button']");
          if (chatButton) {
            await chatButton.click();
            console.log(`💬 Chat opened for ${nama}`);

            const drawer = page.locator("div[data-testid='drawer-container']");
            await drawer.waitFor({ state: "visible", timeout: 5000 });
            await page.waitForTimeout(1000);

            const closeButton = drawer.locator("svg.sc-eiQriw");
            if (await closeButton.isVisible()) {
              await closeButton.click();
              console.log(`❌ Chat closed for ${nama}`);
            }

            await page.waitForTimeout(500);
          }
        } catch (err) {
          console.warn("⚠️ Error processing a row:", err);
        }
      }
    }

    // Loop through pages
    while (true) {
      await closePopupIfExists(page); // ✅ check popup on every page
      await extractRows();

      const nextButton = await page.$("button[data-testid='next-page']");
      const disabled = await nextButton?.getAttribute("disabled");
      if (disabled !== null) break;

      await nextButton.click();
      await page.waitForTimeout(2000);
    }

    // Save JSON
    fs.writeFileSync(savePath, JSON.stringify(results, null, 2));
    console.log("✅ Data saved to", savePath);
  } catch (err) {
    console.error("❌ Error:", err);
    await browser.close();
  } finally {
    // await browser.close(); // keep open for debugging
  }
})();
