import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";

// Clerk's bot check keeps requests open, so a page would never count as idle. Tests stay on this site.
test.beforeEach(async ({ page }) => {
  await page.route(/\.clerk\.(accounts\.dev|com)/, (route) => route.abort());
});

test("landing page renders hero, card-swap controls, reduced motion, and navigation to /overview", async ({ page }) => {
  await page.goto("/");
  await expect(
    page.getByRole("heading", { level: 1, name: "Every unsure transaction gets a second opinion" }),
  ).toBeVisible();

  // Pause/Play control is present and toggles
  const pauseBtn = page.getByRole("button", { name: "Pause card rotation" });
  await expect(pauseBtn).toBeVisible();
  await pauseBtn.click();
  await expect(page.getByRole("button", { name: "Play card rotation" })).toBeVisible();

  // The cards show real test payments
  await expect(page.getByText("ULB test, seed 42").first()).toBeVisible();
  await expect(page.getByText(/illustrative/i)).toHaveCount(0);

  // The header hides while scrolling down and returns at the top. Open dashboard goes to /overview
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.getByRole("link", { name: "Open dashboard" }).first().click();
  await expect(page).toHaveURL(/\/overview$/);
  await expect(page.getByRole("heading", { level: 1, name: "Fraud detection workspace" })).toBeVisible();
});

test("landing page respects prefers-reduced-motion", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/");
  await expect(page.getByText("Static stack")).toBeVisible();
});

test("landing headline parts around the card and shows the test results", async ({ page }) => {
  const box = page.getByText("56 of 75 frauds caught", { exact: true }).first();
  for (const width of [1440, 390]) {
    await page.setViewportSize({ width, height: 844 });
    await page.emulateMedia({ reducedMotion: "no-preference" });
    await page.goto("/");
    await expect(box).toBeHidden();
    await page.evaluate(() => window.scrollTo(0, window.innerHeight));
    await expect(box).toBeVisible();
    await expect(page.getByText("8 false alerts", { exact: true })).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
  }
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/");
  await expect(box).toBeVisible();
});

for (const [path, heading, evidence] of [
  ["/overview", "Fraud detection workspace", "Sample test transactions"],
  ["/data", "Datasets", "Fraud by split"],
  ["/reduction", "Feature reduction", "Explained variance"],
  ["/scoring", "Transaction scoring", "Score a transaction CSV"],
  ["/comparison", "Model comparison", "Benchmark metrics"],
  ["/diagnostics", "Diagnostics", "Circuit register"],
  ["/roadmap", "Development roadmap", "Foundation and scaffold"],
]) {
  test(`shows ${path} with placeholder labels when no run is published`, async ({ page }) => {
    await page.route("**/api/runs/active", (route) => route.fulfill({ status: 404, json: { code: "run_missing", message: "The requested run is unavailable.", request_id: "none" } }));
    await page.goto(path);
    await page.waitForLoadState("networkidle");
    const sourceSelect = page.getByRole("combobox", { name: "Data source", exact: true });
    await sourceSelect.selectOption("stub");
    await expect(page.getByRole("heading", { level: 1, name: heading })).toBeVisible();
    await expect(page.getByText("Placeholder data", { exact: true })).toBeVisible();
    await expect(page.getByText(evidence).first()).toBeVisible();
    if (path === "/scoring") {
      // Upload scoring needs no published run, so the form is ready once it has rows
      const score = page.getByRole("button", { name: "Score batch" });
      await expect(score).toBeDisabled();
      await page.getByRole("textbox", { name: "CSV contents" }).fill([
        ["Time", ...Array.from({ length: 28 }, (_, index) => `V${index + 1}`), "Amount"].join(","),
        [0, ...Array(28).fill(0.1), 20].join(","),
      ].join("\n"));
      await expect(score).toBeEnabled();
    }
  });
}

test("standards page shows each evidence tab and fits a phone", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/standards");
  await expect(page.getByRole("heading", { level: 1, name: "Standards" })).toBeVisible();
  for (const [tab, heading] of [
    ["Performance report", "How sure are we?"],
    ["Risk register", "Risk register"],
    ["AI policy", "Review schedule"],
    ["Security", "Security controls"],
  ] as const) {
    await page.getByRole("tab", { name: tab }).click();
    await expect(page.getByRole("heading", { level: 2, name: heading })).toBeVisible();
    // Contrast is only meaningful once the tab colours have finished fading
    await page.evaluate(() => Promise.all(document.getAnimations().filter((item) => item instanceof CSSTransition).map((item) => item.finished.catch(() => null))));
    const results = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"]).analyze();
    expect(results.violations).toEqual([]);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
  }
});

test("batch review flow scores CSV rows and inspects trace", async ({ page }) => {
  const featureNames = [...Array.from({ length: 28 }, (_, i) => `V${i + 1}`), "Amount"];
  await page.route("**/api/runs/active", (route) =>
    route.fulfill({
      json: {
        mode: "live",
        run_id: "mock-batch-run",
        policy_id: "mock-policy",
        feature_schema_id: "ulb-v1",
        feature_names: featureNames,
        dataset_sha256: "abc",
        split_manifest_sha256: "def",
        seed: 42,
        quantum_routing_enabled: true,
      },
    }),
  );
  await page.route("**/api/score", (route) =>
    route.fulfill({
      json: {
        request_id: "req-batch-1",
        mode: "live",
        bundle_id: "mock-batch-run",
        policy_id: "mock-policy",
        classical: { model_id: "xgboost", score: 0.54, elapsed_ms: 0.25 },
        quantum: { model_id: "qsvm", score: 0.78, elapsed_ms: 0.42 },
        classical_decision: "clear",
        final_score: 0.78,
        threshold: 0.62,
        decision: "review",
        route: "quantum_rescored",
        fallback_reason: null,
        stages: [
          { name: "Classical screen", invoked: true, score: 0.54, latency_ms: 0.25, notes: "Inside band" },
          { name: "Quantum re-score", invoked: true, score: 0.78, latency_ms: 0.42, notes: "QSVM re-scored" },
        ],
        evidence: { shap: [{ feature: "V4", margin_contribution: 0.42 }], support_similarities: [0.91] },
      },
    }),
  );

  await page.goto("/scoring");
  await page.getByRole("combobox", { name: "Data source", exact: true }).selectOption("live");
  await page.getByRole("button", { name: "Batch review" }).click();
  const header = featureNames.join(",");
  const row = [...Array(28).fill("0"), "42.5"].join(",");
  await page.getByLabel("CSV contents").fill(`${header}\n${row}`);
  await page.getByRole("button", { name: "Score batch" }).click();
  await expect(page.getByRole("heading", { name: "Review queue" })).toBeVisible();
  await page.getByRole("button", { name: "Inspect CSV line 2" }).click();
  await expect(page.getByRole("heading", { name: "Scoring trace" })).toBeVisible();
  await expect(page.getByText("Review recommendation changed")).toBeVisible();
});

test("keyboard navigation stays usable on mobile with reduced motion", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/overview");
  await page.keyboard.press("Tab");
  await expect(page.getByRole("link", { name: "Skip to content" })).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("main")).toBeFocused();
  await page.getByRole("button", { name: "Open workspace navigation" }).click();
  await expect(page.getByRole("navigation", { name: "Workspace" })).toBeVisible();
  await page.keyboard.press("Escape");
  const horizontalOverflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth);
  expect(horizontalOverflow).toBe(false);
});

test("never shows placeholder figures by default", async ({ page }) => {
  await page.route("**/api/**", (route) => route.abort());
  for (const path of ["/overview", "/comparison", "/diagnostics", "/scoring"]) {
    await page.goto(path);
    await expect(page.getByRole("combobox", { name: "Data source", exact: true })).toHaveValue("live");
    await expect(page.getByText("Placeholder data", { exact: true })).toHaveCount(0);
  }
});

test("API-down fallback renders gracefully on landing page", async ({ page }) => {
  await page.route("**/health", (route) => route.abort());
  await page.route("**/api/**", (route) => route.abort());
  await page.goto("/");
  await expect(page.getByText(/Start the API to try this/).first()).toBeVisible();
  await expect(page.getByText("Results load from the active run")).toBeVisible();
});

for (const theme of ["dark", "light"] as const) {
  for (const route of ["/", "/overview", "/data", "/reduction", "/scoring", "/comparison", "/diagnostics", "/standards", "/roadmap", "/login"]) {
    test(`axe accessibility check passes on ${route} (${theme} theme)`, async ({ page }) => {
      await page.addInitScript((selectedTheme) => {
        window.localStorage.setItem("needlecast-theme", selectedTheme);
      }, theme);
      await page.goto(route);
      await page.waitForLoadState("networkidle");
      await expect(page.locator(".nc-loader")).toHaveCount(0);
      const results = await new AxeBuilder({ page })
        .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"])
        .analyze();
      expect(results.violations).toEqual([]);
    });
  }
}

test.describe("published run", () => {
  test.skip(process.env.NEEDLECAST_BROWSER_LIVE !== "1", "Requires a published M07 bundle and the ULB evidence artifacts.");

  test("keeps measured evidence available across pages and handles missing runs", async ({ page }) => {
    await page.goto("/overview");
    await page.getByRole("combobox", { name: "Data source", exact: true }).selectOption("live");
    await expect(page.getByText("Held-out transactions")).toBeVisible();
    await expect(page.getByText("Placeholder data", { exact: true })).toHaveCount(0);
    for (const [link, heading] of [
      ["Datasets", "ULB credit card fraud dataset"],
      ["Feature reduction", "PCA transformation"],
      ["Model comparison", "Benchmark metrics"],
      ["Diagnostics", "Circuit register"],
    ]) {
      await page.getByRole("link", { name: new RegExp(link) }).click();
      await expect(page.getByRole("heading", { name: heading, exact: true })).toBeVisible();
    }
    await expect(page.getByText("Used in our model")).toBeVisible();
    await page.getByRole("radio", { name: "IQP" }).check();
    await expect(page.getByRole("img", { name: /IQP circuit with 8 qubits, 176 gates/ })).toBeVisible();
    await expect(page.getByRole("heading", { name: "PCA experiment: 4 qubits or 8?" })).toBeVisible();
    await page.getByRole("radio", { name: "8 qubits" }).check();
    await expect(page.getByText("Our choice")).toBeVisible();
    await page.getByRole("radio", { name: "Kernel" }).check();
    await expect(page.getByRole("heading", { name: "Class-sorted kernel" })).toBeVisible();
    await page.getByRole("radio", { name: "Noise" }).check();
    const noise = page.getByRole("heading", { name: "Paired shot and noise sensitivity" })
      .or(page.getByText("This run has no recorded noise or shot-sensitivity results."));
    await expect(noise).toBeVisible();
    await page.getByLabel("Published run ID").fill("missing-run");
    await page.getByRole("button", { name: "Load run" }).click();
    await expect(page.getByRole("alert").filter({ hasText: "The requested run is unavailable." })).toBeVisible();
  });

  test("shows the active bundle, TreeSHAP evidence, and typed fallback", async ({ page }) => {
    await page.goto("/scoring");
    await page.getByRole("combobox", { name: "Data source", exact: true }).selectOption("live");
    const synthetic = Object.fromEntries(Array.from({ length: 28 }, (_, index) => [`V${index + 1}`, 0]));
    await page.getByLabel("Transaction features as JSON").fill(JSON.stringify({ ...synthetic, Amount: 42.5 }));
    const response = page.waitForResponse((url) => url.url().endsWith("/api/score"));
    await page.getByRole("button", { name: "Score transaction" }).click();
    const scored = await (await response).json();
    expect(scored.mode).toBe("live");
    await expect(page.getByRole("heading", { name: "Classical feature contributions" })).toBeVisible();
    await expect(page.getByRole("table").filter({ hasText: "Margin contribution" })).toBeVisible();
    await expect(page.getByRole("definition").filter({ hasText: scored.bundle_id })).toBeVisible();
    await page.route("**/api/score", (route) =>
      route.fulfill({
        json: {
          ...scored,
          route: "classical_fallback",
          fallback_reason: "quantum_timeout",
          quantum: null,
        },
      }),
    );
    await page.getByRole("button", { name: "Score transaction" }).click();
    await expect(page.getByText("Quantum stage timed out. Applied the classical threshold.")).toBeVisible();
  });

  test("streams an uploaded CSV through the live model", async ({ page }) => {
    await page.route("**/api/assistant/**", (route) => route.abort());
    await page.goto("/stream");
    const names = [...Array.from({ length: 28 }, (_, index) => `V${index + 1}`), "Amount"];
    const csv = (rows: number, columns = names) =>
      [columns.join(","), ...Array.from({ length: rows }, (_, row) => columns.map((name) => (name === "Amount" ? row + 1 : 0)).join(","))].join("\n");
    const upload = (name: string, text: string) =>
      page.getByLabel("Stream your own CSV").setInputFiles({ name, mimeType: "text/csv", buffer: Buffer.from(text) });

    await upload("long.csv", csv(150));
    await expect(page.getByText("Streaming the first 100 transactions from long.csv.")).toBeVisible();
    await upload("broken.csv", csv(2, names.slice(1)));
    await expect(page.getByRole("alert").filter({ hasText: "broken.csv was not loaded. The CSV is missing these columns: V1." })).toBeVisible();

    await upload("mine.csv", csv(3));
    await expect(page.getByText("Streaming 3 transactions from mine.csv.")).toBeVisible();
    await page.getByLabel("Speed").selectOption("Fast");
    const sent = page.waitForRequest((request) => request.url().endsWith("/api/score"));
    await page.getByRole("button", { name: "Start stream" }).click();
    expect((await sent).postDataJSON().transaction.Amount).toBe(1);
    await expect(page.getByText("Stream complete")).toBeVisible();
    await expect(page.getByRole("heading", { name: "CSV line 4" })).toBeVisible();
    await page.getByRole("button", { name: "Use demo transactions" }).click();
    await expect(page.getByText(/^Using 50 demo transactions/)).toBeVisible();
  });
});
