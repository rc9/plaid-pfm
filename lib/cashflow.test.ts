import test from "node:test";
import assert from "node:assert/strict";
import {
  classifyCashflowTransaction,
  isCashflowTransaction,
  isCashflowInflow,
  isCashflowOutflow,
  isAccountTransfer,
  isCreditCardOrLoanPayment,
  isVenmoOrP2P,
  isCheck,
  isBrokerageOrInvestmentActivity,
} from "./cashflow";

test("Cashflow Heuristics Engine (RYO-95)", async (t) => {
  await t.test("Requirement 1: Excludes intra-bank transfers between accounts", () => {
    const intraBankSamples = [
      { name: "Internet transfer from Spending account", amount: -500 },
      { name: "Internet transfer from Spending account", amount: 500 },
      { name: "Transfer from Savings", amount: -1000 },
      { name: "Transfer to Checking", amount: 1000 },
      { name: "Online Transfer from SAV to CHK", amount: -250 },
      { name: "Internal transfer to account ...1234", amount: 400 },
      { name: "Transfer between accounts", amount: -300 },
      { name: "Account transfer to savings", amount: 750 },
      { name: "Recurring transfer to savings", amount: 200 },
      { name: "Automatic transfer from checking", amount: -200 },
    ];

    for (const tx of intraBankSamples) {
      assert.equal(isAccountTransfer(tx), true);
      assert.equal(
        classifyCashflowTransaction(tx),
        "excluded",
        `Expected "${tx.name}" to be excluded from cashflow`
      );
      assert.equal(isCashflowTransaction(tx), false);
    }
  });

  await t.test("Requirement 1: Excludes inter-bank transfers between institutions", () => {
    const interBankSamples = [
      { name: "ONLINE TRANSFER TO ALLY BANK CHK", amount: 1500 },
      { name: "ONLINE TRANSFER FROM ALLY BANK CHK", amount: -1500 },
      { name: "Transfer to Marcus Online Savings", amount: 2000 },
      { name: "ACH Transfer to External Account", amount: 800 },
      { name: "Wire Transfer to Chase", amount: 5000 },
      { name: "Bank Transfer to Capital One 360", amount: 350 },
      {
        name: "External Withdrawal",
        amount: 600,
        categoryDetailed: "TRANSFER_OUT_ACCOUNT_TRANSFER",
      },
      {
        name: "External Deposit",
        amount: -600,
        categoryDetailed: "TRANSFER_IN_ACCOUNT_TRANSFER",
      },
      {
        name: "ACH XFER TO DISCOVER",
        amount: 450,
      },
    ];

    for (const tx of interBankSamples) {
      assert.equal(
        classifyCashflowTransaction(tx),
        "excluded",
        `Expected "${tx.name}" to be excluded from cashflow`
      );
      assert.equal(isCashflowTransaction(tx), false);
    }
  });

  await t.test("Requirement 2: Paying a credit card bill or loan/mortgage is NOT cash coming in", () => {
    const creditCardPayments = [
      {
        name: "AUTOMATIC PAYMENT - THANK",
        amount: -500,
        account: { type: "credit", subtype: "credit card" },
      },
      {
        name: "AUTOPAY PAYMENT - THANK YOU",
        amount: -1250,
        account: { type: "credit", subtype: "credit card" },
      },
      {
        name: "PAYMENT - THANK YOU",
        amount: -300,
        account: { type: "credit" },
      },
      {
        name: "ONLINE PAYMENT - THANK YOU",
        amount: -450,
        account: { type: "credit" },
      },
      {
        name: "CHASE CREDIT CRD EPAY",
        amount: -1200,
        account: { type: "credit" },
      },
      {
        name: "Payment Received - Thank You",
        amount: -800,
        account: { type: "credit" },
      },
      {
        name: "Loan payment received",
        amount: -450,
        account: { type: "loan", subtype: "student loan" },
      },
      {
        name: "Mortgage payment received",
        amount: -2185,
        account: { type: "loan", subtype: "mortgage" },
      },
    ];

    for (const tx of creditCardPayments) {
      assert.equal(isCreditCardOrLoanPayment(tx), true);
      assert.equal(
        classifyCashflowTransaction(tx),
        "excluded",
        `Expected credit card / loan payment "${tx.name}" to NOT be counted as cash coming in`
      );
      assert.equal(isCashflowInflow(tx), false);
    }

    // Checking side paying credit card is also an excluded transfer
    const checkingPayingCreditCard = [
      {
        name: "AUTOMATIC PAYMENT - THANK",
        amount: 500,
        account: { type: "depository", subtype: "checking" },
      },
      {
        name: "AUTOPAY PAYMENT - THANK YOU",
        amount: 1250,
        account: { type: "depository", subtype: "checking" },
      },
      {
        name: "CHASE CREDIT CRD EPAY",
        amount: 1200,
        account: { type: "depository", subtype: "checking" },
      },
      {
        name: "CITI CARD ONLINE PAYMENT",
        amount: 350,
        categoryDetailed: "LOAN_PAYMENTS_CREDIT_CARD_PAYMENT",
      },
    ];

    for (const tx of checkingPayingCreditCard) {
      assert.equal(isCreditCardOrLoanPayment(tx), true);
      assert.equal(
        classifyCashflowTransaction(tx),
        "excluded",
        `Expected checking CC payment "${tx.name}" to be excluded`
      );
    }
  });

  await t.test("Requirement 3: Transfer exceptions such as Venmo transfers count as income/positive cashflow", () => {
    const venmoSamples = [
      { name: "Venmo", amount: -150 },
      { name: "VENMO CASHOUT", amount: -200 },
      { name: "VENMO TRANSFER", amount: -75 },
      { name: "Venmo cashout transfer to checking", amount: -300 },
      { name: "Transfer from Venmo", amount: -50 },
      { name: "Venmo *Dinner split", amount: -60 },
      { name: "Zelle transfer from Alice", amount: -120 },
      { name: "Cash App*Transfer", amount: -85 },
      { name: "PayPal instant transfer", amount: -110 },
    ];

    for (const tx of venmoSamples) {
      assert.equal(isVenmoOrP2P(tx), true);
      assert.equal(
        classifyCashflowTransaction(tx),
        "inflow",
        `Expected Venmo/P2P "${tx.name}" to be counted as inflow`
      );
      assert.equal(isCashflowInflow(tx), true);
    }

    // Venmo outgoing payment counts as outflow
    const venmoOutflow = { name: "Venmo *John Doe", amount: 45 };
    assert.equal(isVenmoOrP2P(venmoOutflow), true);
    assert.equal(classifyCashflowTransaction(venmoOutflow), "outflow");
    assert.equal(isCashflowOutflow(venmoOutflow), true);
  });

  await t.test("Requirement 4: Checks represent cashflow accurately both in and out", () => {
    const checkDeposits = [
      { name: "Check Deposit #104", amount: -500 },
      { name: "Mobile Check Deposit", amount: -1200 },
      { name: "CHECK #1234", amount: -250 },
      { name: "DEPOSIT CHECK #987", amount: -400 },
      { name: "Customer Check Deposit", amount: -1500 },
    ];

    for (const tx of checkDeposits) {
      assert.equal(isCheck(tx), true);
      assert.equal(
        classifyCashflowTransaction(tx),
        "inflow",
        `Expected check deposit "${tx.name}" to count as inflow`
      );
      assert.equal(isCashflowInflow(tx), true);
    }

    const checkOutflows = [
      { name: "Check #502", amount: 300 },
      { name: "CHECK PAID #1045", amount: 150 },
      { name: "Draft Check 9081", amount: 600 },
      { name: "Check Payment", amount: 220 },
    ];

    for (const tx of checkOutflows) {
      assert.equal(isCheck(tx), true);
      assert.equal(
        classifyCashflowTransaction(tx),
        "outflow",
        `Expected check payment "${tx.name}" to count as outflow`
      );
      assert.equal(isCashflowOutflow(tx), true);
    }

    // Critical: ALLY BANK CHK is a checking account abbreviation, NOT a paper check
    const allyBankChk = { name: "ONLINE TRANSFER TO ALLY BANK CHK", amount: 500 };
    assert.equal(isCheck(allyBankChk), false);
    assert.equal(classifyCashflowTransaction(allyBankChk), "excluded");
  });

  await t.test("Requirement 5: 'Increase from Brokerage activity' counts as real cashflow", () => {
    const brokerageSamples = [
      { name: "Increase from Brokerage activity", amount: -1500 },
      { name: "Increase from Brokerage Activity", amount: -2200 },
      { name: "Vanguard Total Stock ETF Dividend (VTI)", amount: -284.5 },
      { name: "Marcus Online Savings Interest", amount: -176.85 },
      { name: "Fidelity Brokerage Interest", amount: -45.2 },
      { name: "Schwab Capital Gain Distribution", amount: -320 },
    ];

    for (const tx of brokerageSamples) {
      assert.equal(isBrokerageOrInvestmentActivity(tx), true);
      assert.equal(
        classifyCashflowTransaction(tx),
        "inflow",
        `Expected brokerage/yield activity "${tx.name}" to count as real inflow`
      );
      assert.equal(isCashflowInflow(tx), true);
    }
  });

  await t.test("Heuristic safety: Travel and transportation phrases containing 'transfer' are not excluded", () => {
    const travelSamples = [
      { name: "Airport Transfer Shuttle", amount: 65 },
      { name: "Grand Canyon Transfer Tours", amount: 120 },
      { name: "Hotel Transfer Service", amount: 45 },
    ];

    for (const tx of travelSamples) {
      assert.equal(
        classifyCashflowTransaction(tx),
        "outflow",
        `Expected travel expense "${tx.name}" to remain an outflow`
      );
      assert.equal(isCashflowOutflow(tx), true);
    }
  });

  await t.test("Standard transactions: Retail refunds and everyday living expenses", () => {
    // Retail refunds on credit cards count as inflow (money back)
    const refund = {
      name: "Amazon.com Refund",
      merchantName: "Amazon",
      amount: -45,
      account: { type: "credit" },
    };
    assert.equal(classifyCashflowTransaction(refund), "inflow");

    // Regular expenses
    const dining = { name: "Nobu Downtown", amount: 142.8 };
    assert.equal(classifyCashflowTransaction(dining), "outflow");

    const groceries = { name: "Whole Foods Market", amount: 89.25 };
    assert.equal(classifyCashflowTransaction(groceries), "outflow");

    // Housing expense on checking
    const mortgageOutflow = {
      name: "Rocket Mortgage Monthly Payment",
      amount: 2185,
      account: { type: "depository" },
    };
    assert.equal(classifyCashflowTransaction(mortgageOutflow), "outflow");

    // Salary paycheck
    const salary = { name: "Tech Corp Direct Deposit", amount: -4850 };
    assert.equal(classifyCashflowTransaction(salary), "inflow");

    // Zero amount
    const zero = { name: "Test Zero Amount", amount: 0 };
    assert.equal(classifyCashflowTransaction(zero), "excluded");
  });
});
