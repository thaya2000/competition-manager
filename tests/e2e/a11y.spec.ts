import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { loginAs } from "./helpers";

// WCAG 2.2 AA axe pass over the main screens (README 8.8 / 16). Fails on serious and critical findings.
const TAGS = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"];

async function expectNoSeriousViolations(page: Page) {
  const results = await new AxeBuilder({ page }).withTags(TAGS).analyze();
  const bad = results.violations.filter((v) => v.impact === "serious" || v.impact === "critical");
  expect(
    bad.map((v) => ({ id: v.id, impact: v.impact, nodes: v.nodes.slice(0, 3).map((n) => n.target.join(" ")) })),
  ).toEqual([]);
}

test.describe("public screens", () => {
  for (const [name, path] of [["login", "/login"], ["judge login", "/judge"], ["board", "/board"]] as const) {
    test(name, async ({ page }) => {
      await page.goto(path);
      await page.waitForLoadState("networkidle");
      await expectNoSeriousViolations(page);
    });
  }
});

test.describe("staff screens", () => {
  test.beforeEach(async ({ page }) => {
    await loginAs(page);
  });

  for (const [name, path] of [
    ["dashboard", "/dashboard"],
    ["register", "/registration/register"],
    ["mark entry", "/competition/marks"],
  ] as const) {
    test(name, async ({ page }) => {
      await page.goto(path);
      await page.waitForLoadState("networkidle");
      await expectNoSeriousViolations(page);
    });
  }
});
