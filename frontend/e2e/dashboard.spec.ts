import { expect, test } from "@playwright/test";

for (const [path, heading, evidence] of [
  ["/", "Fraud detection workspace", "Sample test transactions"],
  ["/data", "Datasets", "Fraud by split"],
  ["/reduction", "Feature reduction", "Explained variance"],
  ["/scoring", "Transaction scoring", "Score transaction"],
  ["/comparison", "Model comparison", "Benchmark metrics"],
  ["/diagnostics", "Diagnostics", "Circuit register"],
  ["/roadmap", "Development roadmap", "Foundation and scaffold"],
]) {
  test(`shows ${path} with placeholder labels`, async ({ page }) => {
    await page.goto(path);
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

test("keyboard navigation stays usable on mobile with reduced motion", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/");
  await page.keyboard.press("Tab");
  await expect(page.getByRole("link", { name: "Skip to content" })).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("main")).toBeFocused();
  await expect(page.getByRole("navigation", { name: "Workspace" })).toBeVisible();
  const horizontalOverflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth);
  expect(horizontalOverflow).toBe(false);
});

test.describe("published run", () => {
  test.skip(process.env.NEEDLECAST_BROWSER_LIVE !== "1", "Requires a published M07 bundle and the ULB evidence artifacts.");

  test("keeps measured evidence available across pages and handles missing runs", async ({ page }) => {
    await page.goto("/");
    await page.getByRole("combobox", { name: "Data source", exact: true }).selectOption("live");
    await expect(page.getByText("Held-out transactions")).toBeVisible();
    await expect(page.getByText("Placeholder data", { exact: true })).toHaveCount(0);
    for (const [link, heading] of [
      ["Datasets", "ULB credit card fraud dataset"],
      ["Feature reduction", "PCA transformation"],
      ["Model comparison", "Benchmark metrics"],
      ["Diagnostics", "Circuit register"],
    ]) {
      await page.getByRole("link", { name: link, exact: true }).click();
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
    const response = page.waitForResponse(url => url.url().endsWith("/api/score"));
    await page.getByRole("button", { name: "Score transaction" }).click();
    const scored = await (await response).json();
    expect(scored.mode).toBe("live");
    await expect(page.getByRole("heading", { name: "Classical feature contributions" })).toBeVisible();
    await expect(page.getByRole("table").filter({ hasText: "Margin contribution" })).toBeVisible();
    await expect(page.getByRole("definition").filter({ hasText: scored.bundle_id })).toBeVisible();
    await page.route("**/api/score", route => route.fulfill({ json: {
      ...scored, route: "classical_fallback", fallback_reason: "quantum_timeout", quantum: null,
    } }));
    await page.getByRole("button", { name: "Score transaction" }).click();
    await expect(page.getByText("Quantum stage timed out. Applied the classical threshold.")).toBeVisible();
  });
});
