const db = require('../lib/db');
const userService = require('./userService');

class PayoutService {
  async initiateWithdrawal(userId, amount) {
    const parsedAmount = Number(amount);
    if (isNaN(parsedAmount) || parsedAmount <= 0) {
      throw new Error("Invalid withdrawal amount. Must be greater than zero.");
    }

    const user = await userService.getUser(userId);

    if (user.withdrawableBalance < parsedAmount) {
      throw new Error(`Insufficient funds. Your withdrawable balance is ₹${user.withdrawableBalance}.`);
    }

    const eligibility = await userService.checkWithdrawalEligibility(userId);
    if (!eligibility.eligible) {
      const remainingHours = (eligibility.remainingMs / (1000 * 60 * 60)).toFixed(1);
      throw new Error(`Withdrawal restricted. You can only withdraw once every 24 hours. Please retry in ${remainingHours} hours.`);
    }

    await userService.updateBalance(userId, -parsedAmount);

    await userService.recordWithdrawalTime(userId, new Date());

    const payout = await db.payouts.create({
      userId,
      amount: parsedAmount,
      type: 'withdrawal',
      status: 'pending',
      initiatedAt: new Date()
    });

    return payout;
  }

  async completePayout(payoutId) {
    const payout = await db.payouts.findById(payoutId);
    if (!payout) {
      throw new Error(`Payout with ID ${payoutId} not found.`);
    }

    if (payout.status !== 'pending') {
      throw new Error(`Payout is already in a final state: ${payout.status}`);
    }

    payout.status = 'success';
    payout.completedAt = new Date();
    await db.payouts.save(payout);

    return payout;
  }

  async failPayout(payoutId, reason = 'Bank system error') {
    const payout = await db.payouts.findById(payoutId);
    if (!payout) {
      throw new Error(`Payout with ID ${payoutId} not found.`);
    }

    if (payout.status === 'failed' || payout.status === 'cancelled') {
      throw new Error(`Payout is already in a failed or cancelled state.`);
    }

    const userId = payout.userId;
    const amount = payout.amount;

    payout.status = 'failed';
    payout.completedAt = new Date();
    payout.failureReason = reason;
    await db.payouts.save(payout);

    await userService.updateBalance(userId, amount);

    await userService.resetWithdrawalLock(userId);

    return {
      payout,
      refundedAmount: amount,
      withdrawalLockCleared: true
    };
  }

  async getPayoutsByUser(userId) {
    return db.payouts.find({ userId });
  }
}

module.exports = new PayoutService();
