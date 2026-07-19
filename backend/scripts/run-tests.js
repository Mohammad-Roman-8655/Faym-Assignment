/**
   * Automated Unit Test Suite for User Payout Management System
   * Evaluates core LLD service layers, edge cases, and business rules.
   */
const db = require('../lib/db');
const userService = require('../services/userService');
const saleService = require('../services/saleService');
const payoutService = require('../services/payoutService');

let totalTests = 0;
let passedTests = 0;

function assert(condition, message) {
  totalTests++;
  if (condition) {
    passedTests++;
    console.log(`✅ [PASS] ${message}`);
  } else {
    console.error(`❌ [FAIL] ${message}`);
    process.exitCode = 1;
  }
}

async function runTests() {
  console.log("🚀 Starting automated LLD test suite...\n");

  try {
    // 0. Connect to DB (will automatically fallback to mock if no connection is active)
    await db.connect();

    // 1. Reset database to seeded state
    await db.reset();
    console.log("Database reset to initial state.");

    // ==========================================================
    // Test Case 1: Initial Database Seeding & User Info
    // ==========================================================
    console.log("\n--- TEST CASE 1: Initial States ---");
    const user = await userService.getUser('john_doe');
    assert(user._id === 'john_doe', "Should retrieve user john_doe");
    assert(user.withdrawableBalance === 0, "Initial balance for john_doe should be ₹0");
    assert(user.lastWithdrawalAt === null, "Initial lastWithdrawalAt should be null");

    // ==========================================================
    // Test Case 2: Create Sales & Advance Payouts Job
    // ==========================================================
    console.log("\n--- TEST CASE 2: Advance Payout (10% Rule) ---");
    
    // We already have 3 pending sales of ₹40 each for john_doe (total = 120) from seed
    const advanceResult = await saleService.processAdvancePayouts();
    assert(advanceResult.processedSalesCount === 3, "Should process 3 pending sales");
    assert(advanceResult.totalAdvancePaid === 12, "Total advance paid should be 10% of ₹120 = ₹12");

    // Verify user balance updated
    const userAfterAdvance = await userService.getUser('john_doe');
    assert(userAfterAdvance.withdrawableBalance === 12, "john_doe's balance should now be ₹12");

    // Verify sales status updated
    const sales = await db.sales.find({ userId: 'john_doe' });
    sales.forEach(sale => {
      assert(sale.advancePayoutStatus === 'paid', `Sale ${sale._id} should be marked paid`);
      assert(sale.advancePaidAmount === 4, `Sale ${sale._id} should have ₹4 advance paid`);
    });

    // Idempotency check: run job again, nothing should happen
    const idleResult = await saleService.processAdvancePayouts();
    assert(idleResult.processedSalesCount === 0, "Subsequent advance job should process 0 sales");
    assert(idleResult.totalAdvancePaid === 0, "Subsequent advance job should pay ₹0");

    // ==========================================================
    // Test Case 3: Reconciliation (Case 1: Approved Sale)
    // ==========================================================
    console.log("\n--- TEST CASE 3: Reconciliation - Approved Sale ---");
    
    // Let's create a specific sale of ₹30 to test Case 1 from the prompt:
    // Earnings = ₹30, Advance paid = ₹3
    const sale30 = await saleService.createSale({ userId: 'john_doe', brand: 'brand_1', earning: 30 });
    assert(sale30.status === 'pending', "New sale should be pending");

    // Process advance payout for this sale
    const adv30 = await saleService.processAdvancePayouts();
    assert(adv30.totalAdvancePaid === 3, "Should pay ₹3 advance for ₹30 sale");

    // Reconcile as approved
    const reconApproved = await saleService.reconcileSale(sale30._id || sale30.id, 'approved');
    assert(reconApproved.finalAdjustment === 27, "Approved sale adjustment should be 30 - 3 = ₹27");

    // User balance should increase by finalAdjustment (12 + 3 [from advance] + 27 [from approved recon] = 42)
    const userAfterApprove = await userService.getUser('john_doe');
    assert(userAfterApprove.withdrawableBalance === 42, "john_doe's balance should be ₹42 (12 + 3 + 27)");

    // ==========================================================
    // Test Case 4: Reconciliation (Case 2: Rejected Sale)
    // ==========================================================
    console.log("\n--- TEST CASE 4: Reconciliation - Rejected Sale ---");

    // Let's create a specific sale of ₹50 to test Case 2 from the prompt:
    // Earnings = ₹50, Advance paid = ₹5. After reject, adjustment = -₹5
    const sale50 = await saleService.createSale({ userId: 'john_doe', brand: 'brand_2', earning: 50 });
    
    // Process advance
    const adv50 = await saleService.processAdvancePayouts();
    assert(adv50.totalAdvancePaid === 5, "Should pay ₹5 advance for ₹50 sale");

    // Reconcile as rejected
    const reconRejected = await saleService.reconcileSale(sale50._id || sale50.id, 'rejected');
    assert(reconRejected.finalAdjustment === -5, "Rejected sale adjustment should be -₹5");

    // User balance should adjust by -₹5 (current balance = 42 + 5 [from advance] - 5 [from rejected recon] = 42)
    const userAfterReject = await userService.getUser('john_doe');
    assert(userAfterReject.withdrawableBalance === 42, "john_doe's balance should be adjusted back to ₹42");

    // ==========================================================
    // Test Case 5: Withdrawal Cooldown (24-Hour Restriction)
    // ==========================================================
    console.log("\n--- TEST CASE 5: Withdrawal & Cooldown ---");

    // First withdrawal should succeed
    const withdrawal1 = await payoutService.initiateWithdrawal('john_doe', 10);
    assert(withdrawal1.status === 'pending', "Withdrawal status should be pending");
    assert(withdrawal1.amount === 10, "Withdrawal amount should be ₹10");

    const userPostWithdrawal = await userService.getUser('john_doe');
    assert(userPostWithdrawal.withdrawableBalance === 32, "Withdrawable balance should deduct to ₹32");
    assert(userPostWithdrawal.lastWithdrawalAt !== null, "lastWithdrawalAt should be set");

    // Subsequent withdrawal within 24h should fail
    try {
      await payoutService.initiateWithdrawal('john_doe', 5);
      assert(false, "Should have thrown cooldown lock error!");
    } catch (err) {
      assert(err.message.includes("restricted") || err.message.includes("cooldown") || err.message.includes("once every 24 hours"), "Should block withdrawal with cooldown message");
    }

    // ==========================================================
    // Test Case 6: Failed Payout Recovery Flow
    // ==========================================================
    console.log("\n--- TEST CASE 6: Failed Payout Recovery ---");

    // Fail the withdrawal payout
    const recoveryResult = await payoutService.failPayout(withdrawal1._id || withdrawal1.id, "Bank transfer declined");
    assert(recoveryResult.payout.status === 'failed', "Payout state should update to failed");
    assert(recoveryResult.refundedAmount === 10, "Should refund the ₹10 amount");

    // Verify funds credited back
    const userAfterRecovery = await userService.getUser('john_doe');
    assert(userAfterRecovery.withdrawableBalance === 42, "User balance should be credited back to ₹42");
    assert(userAfterRecovery.lastWithdrawalAt === null, "Withdrawal lock should be cleared (lastWithdrawalAt set to null)");

    // Verify user can immediately withdraw again
    const withdrawal2 = await payoutService.initiateWithdrawal('john_doe', 10);
    assert(withdrawal2.status === 'pending', "Should be able to withdraw again immediately without waiting 24 hours");

    console.log(`\n📋 Test Summary: ${passedTests}/${totalTests} assertions passed.`);
    if (passedTests === totalTests) {
      console.log("🎉 All LLD business rules passed successfully!");
      process.exit(0);
    } else {
      console.error("❌ Some tests failed!");
      process.exit(1);
    }
  } catch (error) {
    console.error("💥 Uncaught error running tests:", error);
    process.exit(1);
  }
}

// Execute
runTests();
