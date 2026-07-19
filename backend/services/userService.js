const db = require('../lib/db');

class UserService {
  async getUser(userId) {
    const user = await db.users.findById(userId);
    if (!user) {
      throw new Error(`User with ID ${userId} not found.`);
    }
    return user;
  }

  async updateBalance(userId, amount) {
    const user = await this.getUser(userId);
    user.withdrawableBalance = Number((user.withdrawableBalance + amount).toFixed(2));
    await db.users.save(user);
    return user;
  }

  async checkWithdrawalEligibility(userId) {
    const user = await this.getUser(userId);
    
    if (!user.lastWithdrawalAt) {
      return { eligible: true, remainingMs: 0 };
    }

    const lastTime = new Date(user.lastWithdrawalAt).getTime();
    const now = Date.now();
    const cooldownMs = 24 * 60 * 60 * 1000; // 24 hours
    const elapsed = now - lastTime;

    if (elapsed < cooldownMs) {
      return {
        eligible: false,
        remainingMs: cooldownMs - elapsed,
        lastWithdrawalAt: user.lastWithdrawalAt
      };
    }

    return { eligible: true, remainingMs: 0 };
  }

  async recordWithdrawalTime(userId, timestamp = new Date()) {
    const user = await this.getUser(userId);
    user.lastWithdrawalAt = timestamp;
    await db.users.save(user);
    return user;
  }

  async resetWithdrawalLock(userId) {
    const user = await this.getUser(userId);
    user.lastWithdrawalAt = null;
    await db.users.save(user);
    return user;
  }
}

module.exports = new UserService();
