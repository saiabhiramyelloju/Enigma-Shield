import { it, expect, afterEach } from "vitest";
import { render, screen, cleanup, fireEvent } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { QueryClientProvider } from "@tanstack/react-query";
import { Meter, local, samples, HistoryList, client, State } from "../src/lib";
import { Analyzer } from "../src/analyzer";
afterEach(cleanup);
it("local preliminary score, repeated indicators and negation", () => {
  expect(local(samples[1] + " Urgently!").score).toBe(75);
  expect(local(samples[0]).score).toBe(0);
  expect(local(samples[3]).score).toBe(0);
  expect(local(samples[2]).score).toBe(35);
});
it("shows a textual risk indication", () => {
  render(<Meter score={62} />);
  expect(screen.getByLabelText(/62 out of 100. High risk/)).toBeTruthy();
});
it("debounces typed input and prevents an empty submission", async () => {
  render(
    <MemoryRouter>
      <QueryClientProvider client={client}>
        <Analyzer />
      </QueryClientProvider>
    </MemoryRouter>,
  );
  expect(
    (screen.getByText("Sign in to analyze") as HTMLButtonElement).disabled,
  ).toBe(true);
  fireEvent.change(screen.getByLabelText("Communication"), {
    target: { value: samples[1] },
  });
  expect(await screen.findByText("High risk")).toBeTruthy();
  fireEvent.click(screen.getByText("Clear"));
  expect(await screen.findByText("Waiting for text")).toBeTruthy();
});
it("renders empty history and retryable errors", () => {
  render(
    <MemoryRouter>
      <HistoryList rows={[]} />
      <State q={{ error: new Error("Service unavailable") }} />
    </MemoryRouter>,
  );
  expect(screen.getByText("Screen a message").getAttribute("href")).toBe(
    "/analyze",
  );
  expect(screen.getByRole("alert").textContent).toContain(
    "Service unavailable",
  );
});
