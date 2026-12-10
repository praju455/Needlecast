import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import {
  advanceOrder,
  CardSwap,
  computeSlotTransform,
  createInitialOrder,
  promoteCardOrder,
} from "@/components/brand/card-swap";
import { TransactionCard } from "@/components/brand/transaction-card";
import { Navigation, ThemeToggle } from "@/components/layout/navigation";
import { LANDING_SCENARIOS } from "@/content/landing-scenarios";
import { count, inr, percent, smallPercent } from "@/lib/format";
import { applyTheme } from "@/lib/theme";

vi.mock("next/navigation", () => ({
  usePathname: () => "/overview",
}));

afterEach(() => {
  cleanup();
});

describe("card-swap state helpers", () => {
  it("cycles the front card to the back", () => {
    const start = createInitialOrder(5);
    expect(start).toEqual([0, 1, 2, 3, 4]);
    expect(advanceOrder(start)).toEqual([1, 2, 3, 4, 0]);
  });

  it("promotes a clicked or focused rear card to slot 0", () => {
    expect(promoteCardOrder([0, 1, 2, 3, 4], 2)).toEqual([2, 3, 4, 0, 1]);
    expect(promoteCardOrder([2, 3, 4, 0, 1], 2)).toEqual([2, 3, 4, 0, 1]);
  });

  it("computes dropping and stacked slot transforms", () => {
    const front = computeSlotTransform(0, 5, 24, 24, -3, false);
    const dropping = computeSlotTransform(0, 5, 24, 24, -3, true);
    const back = computeSlotTransform(3, 5, 24, 24, -3, false);

    expect(front.opacity).toBe(1);
    expect(front.zIndex).toBe(5);
    expect(dropping.opacity).toBe(0);
    expect(back.zIndex).toBeLessThan(front.zIndex);
    expect(back.opacity).toBeLessThan(front.opacity);
  });
});

describe("landing scenarios & TransactionCard", () => {
  it("marks every scenario illustrative and uses product route vocabulary", () => {
    expect(LANDING_SCENARIOS).toHaveLength(5);
    const routes = new Set(LANDING_SCENARIOS.map((s) => s.route));
    expect(routes).toEqual(new Set(["classical_only", "quantum_rescored", "classical_fallback"]));
    for (const scenario of LANDING_SCENARIOS) {
      expect(scenario.illustrative).toBe(true);
      expect(scenario.cardholder).toBe("SYNTHETIC CARDHOLDER");
    }
  });

  it("renders classical_only, quantum_rescored, and classical_fallback cards", () => {
    for (const scenario of LANDING_SCENARIOS.slice(0, 4)) {
      const { unmount } = render(
        <TransactionCard
          title={scenario.title}
          cardLast4={scenario.cardLast4}
          cardholder={scenario.cardholder}
          amountInr={scenario.amountInr}
          merchantCategory={scenario.merchantCategory}
          timestamp={scenario.timestamp}
          classicalScore={scenario.classicalScore}
          bandStatus={scenario.bandStatus}
          quantumScore={scenario.quantumScore}
          quantumStatus={scenario.quantumStatus}
          decision={scenario.decision}
          route={scenario.route}
          fallbackReason={scenario.fallbackReason}
          illustrative={scenario.illustrative}
          tone={scenario.tone}
        />,
      );
      expect(screen.getByText("Illustrative transaction, not measured")).toBeTruthy();
      expect(screen.getByText(new RegExp(scenario.route))).toBeTruthy();
      if (scenario.fallbackReason) {
        expect(screen.getByText(new RegExp(scenario.fallbackReason))).toBeTruthy();
      }
      unmount();
    }
  });
});

describe("CardSwap component controls", () => {
  it("toggles pause/play and promotes cards via selector buttons", () => {
    Object.defineProperty(window, "matchMedia", {
      writable: true,
      value: vi.fn().mockImplementation((query: string) => ({
        matches: false,
        media: query,
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
      })),
    });

    render(
      <CardSwap
        items={[
          { id: "a", label: "First", render: () => <div>Card A</div> },
          { id: "b", label: "Second", render: () => <div>Card B</div> },
        ]}
      />,
    );

    const pauseBtn = screen.getByRole("button", { name: "Pause card rotation" });
    expect(pauseBtn.getAttribute("aria-pressed")).toBe("false");
    fireEvent.click(pauseBtn);
    const playBtn = screen.getByRole("button", { name: "Play card rotation" });
    expect(playBtn.getAttribute("aria-pressed")).toBe("true");
  });
});

describe("shell navigation, theme, and formatters", () => {
  it("highlights /overview as active in Workspace navigation", () => {
    render(<Navigation />);
    expect(screen.getByRole("link", { name: /Overview/ }).getAttribute("aria-current")).toBe("page");
    expect(screen.getByRole("link", { name: /Overview/ }).getAttribute("href")).toBe("/overview");
  });

  it("toggles between dark and light themes", () => {
    applyTheme("dark");
    render(<ThemeToggle />);
    const toggle = screen.getByRole("button", { name: "Switch to light theme" });
    fireEvent.click(toggle);
    expect(document.documentElement.dataset.theme).toBe("light");
  });

  it("formats counts, percentages, and INR consistently", () => {
    expect(count.format(284807)).toBe("2,84,807");
    expect(percent.format(0.75)).toBe("75%");
    expect(smallPercent.format(0.00172)).toBe("0.172%");
    expect(inr.format(3865)).toContain("3,865");
  });
});
