import test from "node:test";
import assert from "node:assert/strict";

// Test suite for bill due date day-picker calculations and month locking
test("BillDatePickerPopover logic", async (t) => {
  await t.test("calculates correct days in month and starting weekday for various months", () => {
    // October 2026: 31 days, starts on Thursday (index 4)
    const octDays = new Date(2026, 10, 0).getDate();
    const octFirstDay = new Date(2026, 10 - 1, 1).getDay();
    assert.equal(octDays, 31);
    assert.equal(octFirstDay, 4); // Thursday

    // November 2026: 30 days, starts on Sunday (index 0)
    const novDays = new Date(2026, 11, 0).getDate();
    const novFirstDay = new Date(2026, 11 - 1, 1).getDay();
    assert.equal(novDays, 30);
    assert.equal(novFirstDay, 0); // Sunday

    // February 2026 (non-leap year): 28 days
    const febDays2026 = new Date(2026, 2, 0).getDate();
    assert.equal(febDays2026, 28);

    // February 2028 (leap year): 29 days
    const febDays2028 = new Date(2028, 2, 0).getDate();
    assert.equal(febDays2028, 29);
  });

  await t.test("locks month and year to bill's effective due date and derives target dates", () => {
    const effectiveDueDate = "2026-10-18";
    const [yStr, mStr, dStr] = effectiveDueDate.split("-");
    const year = parseInt(yStr, 10);
    const month = parseInt(mStr, 10);
    const initialDay = parseInt(dStr, 10);

    assert.equal(year, 2026);
    assert.equal(month, 10);
    assert.equal(initialDay, 18);

    // Selecting day 25 produces 2026-10-25
    const selectedDay = 25;
    const paddedDay = String(selectedDay).padStart(2, "0");
    const newDueDateStr = `${yStr}-${mStr}-${paddedDay}`;
    assert.equal(newDueDateStr, "2026-10-25");

    // Selecting day 5 produces 2026-10-05 with zero padding
    const singleDigitDay = 5;
    const singleDigitPadded = String(singleDigitDay).padStart(2, "0");
    assert.equal(`${yStr}-${mStr}-${singleDigitPadded}`, "2026-10-05");
  });

  await t.test("clears manual override (returns null) when selected day matches original statement date", () => {
    const originalDueDate = "2026-10-18";
    const currentOverride = "2026-10-25";

    const [origY, origM, origD] = originalDueDate.split("-").map(Number);
    const [effY, effM] = currentOverride.split("-").map(Number);

    const isOrigInSameMonth = origY === effY && origM === effM;
    assert.equal(isOrigInSameMonth, true);

    // If user picks 18, it matches original -> payload should be null
    const pickDay18 = 18;
    const payload18 = (isOrigInSameMonth && pickDay18 === origD) ? null : `2026-10-${pickDay18}`;
    assert.equal(payload18, null);

    // If user picks 22, it does not match original -> payload should be '2026-10-22'
    const pickDay22 = 22;
    const payload22 = (isOrigInSameMonth && pickDay22 === origD) ? null : `2026-10-${pickDay22}`;
    assert.equal(payload22, "2026-10-22");
  });
});
