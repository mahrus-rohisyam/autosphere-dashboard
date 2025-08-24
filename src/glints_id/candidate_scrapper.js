require("dotenv").config();
const { chromium } = require("playwright");
const fs = require("fs");
const path = require("path");
const STORAGE_STATE = "auth.json"; // file to store cookies/session
const URL = "https://employers.glints.id/login";
const { GLINT_USN, GLINT_PWD } = process.env;
const URLtoScrap =
  "https://employers.glints.id/manage-candidates?jid=0fa89dfe-0154-4d56-936f-f0a0afdfbd1c";
const fileName =
  "candidates" +
  new Date(Date.now()).toDateString().replace(/ /g, "_") +
  ".json";
(async () => {
  let context, page, browser;

  try {
    browser = await chromium.launch({ headless: false });

    // If we already have cookies, load them
    if (fs.existsSync(STORAGE_STATE)) {
      context = await browser.newContext({ storageState: STORAGE_STATE });
      page = await context.newPage();
      console.log("✅ Loaded saved session from", STORAGE_STATE);
    } else {
      // Fresh login if no cookies exist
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

      // Save session to file for next time
      await context.storageState({ path: STORAGE_STATE });
      console.log("💾 Session saved to", STORAGE_STATE);
    }

    // Close popup if needed
    const tutupButton = page.locator('button:has-text("Tutup")');
    if (await tutupButton.isVisible().catch(() => false)) {
      await tutupButton.click();
      console.log("✅ Tutup button clicked");
    }

    await page.goto(URLtoScrap, { waitUntil: "networkidle" });
    if (await tutupButton.isVisible().catch(() => false)) {
      await tutupButton.click();
      console.log("✅ Tutup button clicked");
    }
    console.log("✅ Navigated to candidate list: ", URLtoScrap);

    let results = [];

    async function extractRows() {
      const rows = await page.$$("tbody tr.Polaris-IndexTable__TableRow");

      for (const row of rows) {
        const candidateId = await row.$eval(
          'td input[type="checkbox"]',
          (el) => el.id
        );

        const cells = await row.$$eval("td", (tds) =>
          tds.map((td) => td.innerText.trim())
        );

        // Extract photo URL safely
        let photoUrl = "";
        try {
          photoUrl = await row.$eval("td img", (el) => el.src);
        } catch (e) {
          photoUrl = "";
        }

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

          // Assign name first
          if (parts.length > 0) {
            nama = parts[0];
          }

          // Detect usia line (contains 'tahun')
          const usiaIndex = parts.findIndex((p) =>
            p.toLowerCase().includes("tahun")
          );
          if (usiaIndex !== -1) {
            usia = parts[usiaIndex];
            // Everything before usiaIndex that's not first line, add to nama
            if (usiaIndex > 1) {
              nama = parts.slice(0, usiaIndex).join(" ");
            }
            // Everything after usiaIndex, assign domisili and status
            if (parts.length > usiaIndex + 1) {
              domisili = parts[usiaIndex + 1] || "";
            }
            if (parts.length > usiaIndex + 2) {
              status = parts.slice(usiaIndex + 2).join(" ");
            }
          } else {
            // If no 'tahun' found, guess domisili and status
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
      }
    }

    // Loop through pages
    while (true) {
      await extractRows();

      const nextButton = await page.$("button[data-testid='next-page']");
      const disabled = await nextButton?.getAttribute("disabled");

      if (disabled !== null) break; // no more pages

      await nextButton.click();
      await page.waitForTimeout(2000);
    }

    // Save as JSON
    fs.writeFileSync(
      path.join(path.join(__dirname, "public"), fileName),
      JSON.stringify(results, null, 2)
    );
    console.log("✅ Data saved to candidates.json");
  } catch (err) {
    console.error("❌ Error:", err);
  } finally {
    // Keep browser open while debugging
    // await browser.close();
  }
})();
