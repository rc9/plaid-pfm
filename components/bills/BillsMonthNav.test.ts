import { describe, it, expect, vi } from "vitest";
import React from "react";
import { renderToString } from "react-dom/server";
import { BillsMonthNav } from "./BillsMonthNav";

describe("BillsMonthNav FE component", () => {
  it("renders month navigation buttons enabled by default", () => {
    const html = renderToString(
      React.createElement(BillsMonthNav, {
        formattedMonthTitle: "November 2026",
        onPrevMonth: () => {},
        onNextMonth: () => {},
        onToday: () => {},
      })
    );

    expect(html).toContain("November 2026");
    expect(html).toContain('aria-label="Previous month"');
    expect(html).toContain('aria-label="Next month"');
    expect(html).toContain('aria-disabled="false"');
    expect(html).not.toMatch(/<button[^>]*\sdisabled/);
  });

  it("disables previous month button when canPrevMonth is false (limited to 3 months back)", () => {
    const html = renderToString(
      React.createElement(BillsMonthNav, {
        formattedMonthTitle: "August 2026",
        onPrevMonth: () => {},
        onNextMonth: () => {},
        onToday: () => {},
        canPrevMonth: false,
        canNextMonth: true,
      })
    );

    expect(html).toContain("August 2026");
    // Previous month button should be disabled with opacity/cursor-not-allowed
    expect(html).toMatch(/<button[^>]*aria-label="Previous month"[^>]*disabled/);
    expect(html).toContain('aria-disabled="true"');
    expect(html).toContain("cursor-not-allowed");
    expect(html).toContain("opacity-30");

    // Next month button should remain enabled
    expect(html).toMatch(/<button[^>]*aria-label="Next month"[^>]*aria-disabled="false"/);
  });

  it("disables next month button when canNextMonth is false (limited to known future statements from liabilities)", () => {
    const html = renderToString(
      React.createElement(BillsMonthNav, {
        formattedMonthTitle: "November 2026",
        onPrevMonth: () => {},
        onNextMonth: () => {},
        onToday: () => {},
        canPrevMonth: true,
        canNextMonth: false,
      })
    );

    expect(html).toContain("November 2026");
    // Next month button should be disabled
    expect(html).toMatch(/<button[^>]*aria-label="Next month"[^>]*disabled/);
    expect(html).toContain('aria-disabled="true"');
    expect(html).toContain("cursor-not-allowed");
    expect(html).toContain("opacity-30");

    // Previous month button should remain enabled
    expect(html).toMatch(/<button[^>]*aria-label="Previous month"[^>]*aria-disabled="false"/);
  });

  it("handles user clicks when enabled and prevents action when disabled", () => {
    let prevCalled = false;
    let nextCalled = false;

    // Both disabled
    const navProps = {
      formattedMonthTitle: "November 2026",
      onPrevMonth: () => { prevCalled = true; },
      onNextMonth: () => { nextCalled = true; },
      onToday: () => {},
      canPrevMonth: false,
      canNextMonth: false,
    };

    const element = BillsMonthNav(navProps);
    // Find previous and next buttons from React elements
    const buttons = element.props.children[0].props.children;
    const prevButton = buttons[0];
    const nextButton = buttons[1];

    expect(prevButton.props.disabled).toBe(true);
    expect(prevButton.props["aria-disabled"]).toBe(true);
    expect(prevButton.props.onClick).toBeUndefined();

    expect(nextButton.props.disabled).toBe(true);
    expect(nextButton.props["aria-disabled"]).toBe(true);
    expect(nextButton.props.onClick).toBeUndefined();

    // Now enabled
    const enabledProps = {
      formattedMonthTitle: "November 2026",
      onPrevMonth: () => { prevCalled = true; },
      onNextMonth: () => { nextCalled = true; },
      onToday: () => {},
      canPrevMonth: true,
      canNextMonth: true,
    };
    const enabledElement = BillsMonthNav(enabledProps);
    const enabledButtons = enabledElement.props.children[0].props.children;
    enabledButtons[0].props.onClick();
    enabledButtons[1].props.onClick();

    expect(prevCalled).toBe(true);
    expect(nextCalled).toBe(true);
  });
});
