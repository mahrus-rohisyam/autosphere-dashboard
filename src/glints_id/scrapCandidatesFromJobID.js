// scrapCandidatesFromJobID.js
const fs = require("fs");
const path = require("path");
const { getContext } = require("./authenticateOnGlints");

/**
 * Scrapes candidate data for a specific jobID
 * @param {string} jobID
 * @returns {Promise<string>} path to saved JSON file
 */
async function scrapCandidatesFromJobID(jobID) {
  const browser = await require("playwright").chromium.launch({
    headless: false,
  });
  const context = await getContext(browser);
  const page = await context.newPage();

  const URLtoScrap = `https://employers.glints.id/manage-candidates?jid=${jobID}`;
  await page.goto(URLtoScrap, { waitUntil: "networkidle" });

  console.log(`✅ Navigated to candidates page for jobID: ${jobID}`);

  const results = [];

  // Function to close popup if exists
  async function closePopupIfExists() {
    const tutupButton = page.locator('button:has-text("Tutup")');
    if (await tutupButton.isVisible({ timeout: 2000 }).catch(() => false)) {
      await tutupButton.click();
      console.log("✅ Tutup popup closed");
    }
  }

  // Extract candidate rows on current page
  async function extractRows() {
    const rows = await page.$$("tbody tr.Polaris-IndexTable__TableRow");

    for (const row of rows) {
      try {
        const cells = await row.$$eval("td", (tds) =>
          tds.map((td) => td.innerText.trim())
        );
        const candidateId = await row.$eval(
          'td input[type="checkbox"]',
          (el) => el.id
        );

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
      } catch (err) {
        console.warn("⚠️ Error processing row:", err);
      }
    }
  }

  // Loop through pages
  while (true) {
    await closePopupIfExists();
    await extractRows();

    const nextButton = await page.$("button[data-testid='next-page']");
    const disabled = await nextButton?.getAttribute("disabled");
    if (disabled !== null) break;

    await nextButton.click();
    await page.waitForTimeout(2000);
  }

  // Save JSON
  const savePath = path.join(
    __dirname,
    "../../public",
    `candidates_${jobID}.json`
  );
  fs.writeFileSync(savePath, JSON.stringify(results, null, 2));
  console.log(`✅ Candidate data saved: ${savePath}`);

  await browser.close();
  return savePath;
}

module.exports = { scrapCandidatesFromJobID };
