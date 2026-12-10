import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";

test("landing page renders hero, card-swap controls, reduced motion, and navigation to /overview", async ({ page }) => {
  await page.goto("/");
  await expect(
    page.getByRole("heading", { level: 1, name: "Give uncertain transactions a second opinion." }),
  ).toBeVisible();

  // Pause/Play control is present and toggles
  const pauseBtn = page.getByRole("button", { name: "Pause card rotation" });
  await expect(pauseBtn).toBeVisible();
  await pauseBtn.click();
  await expect(page.getByRole("button", { name: "Play card rotation" })).toBeVisible();

  // Synthetic illustrative card notice is visible
  await expect(page.getByText("Illustrative transaction, not measured").first()).toBeVisible();

  // Open dashboard navigates to /overview
  await page.getByRole("link", { name: "Open dashboard" }).first().click();
  await expect(page).toHaveURL(/\/overview$/);
  await expect(page.getByRole("heading", { level: 1, name: "Fraud detection workspace" })).toBeVisible();
});

test("landing page respects prefers-reduced-motion", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/");
  await expect(page.getByText("Static stack")).toBeVisible();
});

for (const [path, heading, evidence] of [
  ["/overview", "Fraud detection workspace", "Sample test transactions"],
  ["/data", "Datasets", "Fraud by split"],
  ["/reduction", "Feature reduction", "Explained variance"],
  ["/scoring", "Transaction scoring", "Score transaction"],
  ["/comparison", "Model comparison", "Benchmark metrics"],
  ["/diagnostics", "Diagnostics", "Circuit register"],
  ["/roadmap", "Development roadmap", "Foundation and scaffold"],
]) {
  test(`shows ${path} with placeholder labels`, async ({ page }) => {
    await page.goto(path);
    await page.waitForLoadState("networkidle");
    const sourceSelect = page.getByRole("combobox", { name: "Data source", exact: true });
    await sourceSelect.selectOption("stub");
    await expect(page.getByRole("heading", { level: 1, name: heading })).toBeVisible();
    await expect(page.getByText("Placeholder data", { exact: true })).toBeVisible();
    await expect(page.getByText(evidence).first()).toBeVisible();
    if (path === "/scoring") {
      await page.getByRole("button", { name: "Pick a sample" }).click();
      await page.getByRole("button", { name: "Score transaction" }).click();
      await expect(page.getByRole("heading", { name: "Scoring trace" })).toBeVisible();
    }
  });
}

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

test("API-down fallback renders gracefully on landing page", async ({ page }) => {
  await page.route("**/health", (route) => route.abort());
  await page.route("**/api/**", (route) => route.abort());
  await page.goto("/");
  await expect(page.getByText(/Start the API to try this/).first()).toBeVisible();
  await expect(page.getByText("Results load from the active run")).toBeVisible();
});

for (const theme of ["dark", "light"] as const) {
  for (const route of ["/", "/overview", "/data", "/reduction", "/scoring", "/comparison", "/diagnostics", "/roadmap"]) {
    test(`axe accessibility check passes on ${route} (${theme} theme)`, async ({ page }) => {
      await page.addInitScript((selectedTheme) => {
        window.localStorage.setItem("needlecast-theme", selectedTheme);
      }, theme);
      await page.goto(route);
      await page.waitForLoadState("networkidle");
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
});
