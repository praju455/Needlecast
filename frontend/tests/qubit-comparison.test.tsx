import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it } from "vitest";
import { QubitComparison } from "@/components/run/qubit-comparison";
import results from "@/content/qubits-ulb.json";

afterEach(cleanup);

it("switches between the 4 and 8 qubit circuits and marks our choice", () => {
  const { container } = render(<QubitComparison />);
  expect(container.querySelectorAll("[data-gate]")).toHaveLength(8);
  expect(screen.getByText("Experiment only")).toBeTruthy();
  expect(screen.getByText("57 of 75")).toBeTruthy();
  fireEvent.click(screen.getByLabelText("8 qubits"));
  expect(container.querySelectorAll("[data-gate]")).toHaveLength(16);
  expect(screen.getByText("Our choice")).toBeTruthy();
  expect(screen.getByText("56 of 75")).toBeTruthy();
});

it("gives a short reason that matches the recorded results", () => {
  render(<QubitComparison />);
  expect(screen.getByText(/scored higher on validation in all five seeds/)).toBeTruthy();
  const { runs } = results;
  expect(runs.map((run) => run.q4.caught)).toEqual([57, 57, 56, 56, 56]);
  expect(runs.map((run) => run.q4.refit_caught)).toEqual([56, 57, 56, 56, 56]);
  expect(runs.every((run) => run.q8.caught === 56 && run.lost === 0)).toBe(true);
  expect(results.distinct_extra_frauds).toBe(1);
  expect(runs.every((run) => run.q8.validation_ap > run.q4.validation_ap)).toBe(true);
  expect(runs.filter((run) => run.q8.qsvm_validation_ap > run.q4.qsvm_validation_ap)).toHaveLength(4);
  expect(runs.every((run) => run.q4.map === "angle" && run.q8.map === "angle")).toBe(true);
});
