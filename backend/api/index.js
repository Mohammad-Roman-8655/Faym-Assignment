require('dotenv').config();
const express = require('express');
const cors = require('cors');
const db = require('../lib/db');
const userService = require('../services/userService');
const saleService = require('../services/saleService');
const payoutService = require('../services/payoutService');

const app = express();

app.use(cors());
app.use(express.json());

// Initialize DB connection
db.connect();

const asyncHandler = (fn) => (req, res, next) => {
  Promise.resolve(fn(req, res, next)).catch(next);
};

/**
 * GET /api/dashboard
 */
app.get('/api/dashboard', asyncHandler(async (req, res) => {
  const userId = req.query.userId || 'john_doe';
  
  let user;
  try {
    user = await userService.getUser(userId);
  } catch (err) {
    user = await db.users.create({ _id: userId, name: userId.replace('_', ' ') });
  }

  const sales = await db.sales.find({ userId });
  const payouts = await payoutService.getPayoutsByUser(userId);
  const eligibility = await userService.checkWithdrawalEligibility(userId);

  const allSales = await db.sales.find({});
  const allUsers = await db.users.find({});

  const pendingSales = sales.filter(s => s.status === 'pending');
  const totalPendingEarnings = pendingSales.reduce((sum, s) => sum + s.earning, 0);
  
  const totalAdvancePaid = sales
    .filter(s => s.advancePayoutStatus === 'paid')
    .reduce((sum, s) => sum + s.advancePaidAmount, 0);

  const totalAdjustments = sales
    .filter(s => s.status === 'rejected')
    .reduce((sum, s) => sum - s.advancePaidAmount, 0);

  res.json({
    dbStatus: db.isMock() ? 'Mock Local (db.json)' : 'Live MongoDB',
    user: {
      id: user._id,
      name: user.name,
      withdrawableBalance: user.withdrawableBalance,
      lastWithdrawalAt: user.lastWithdrawalAt,
      eligibility
    },
    aggregates: {
      totalPendingEarnings,
      totalAdvancePaid,
      totalAdjustments
    },
    sales,
    payouts,
    admin: {
      allSales,
      allUsers
    }
  });
}));

/**
 * POST /api/sales
 */
app.post('/api/sales', asyncHandler(async (req, res) => {
  const { userId, brand, earning } = req.body;
  if (!userId || !brand || !earning) {
    return res.status(400).json({ error: "Missing required fields: userId, brand, earning" });
  }

  const sale = await saleService.createSale({ userId, brand, earning });
  res.status(201).json(sale);
}));

/**
 * POST /api/jobs/advance-payout
 */
app.post('/api/jobs/advance-payout', asyncHandler(async (req, res) => {
  const result = await saleService.processAdvancePayouts();
  res.json(result);
}));

/**
 * POST /api/sales/reconcile
 */
app.post('/api/sales/reconcile', asyncHandler(async (req, res) => {
  const { saleId, status } = req.body;
  if (!saleId || !status) {
    return res.status(400).json({ error: "Missing required fields: saleId, status" });
  }

  try {
    const result = await saleService.reconcileSale(saleId, status);
    res.json(result);
  } catch (error) {
    res.status(400).json({ error: error.message });
  }
}));

/**
 * POST /api/withdraw
 */
app.post('/api/withdraw', asyncHandler(async (req, res) => {
  const { userId, amount } = req.body;
  if (!userId || !amount) {
    return res.status(400).json({ error: "Missing required fields: userId, amount" });
  }

  try {
    const payout = await payoutService.initiateWithdrawal(userId, amount);
    res.status(201).json(payout);
  } catch (error) {
    res.status(400).json({ error: error.message });
  }
}));

/**
 * POST /api/payouts/update-status
 */
app.post('/api/payouts/update-status', asyncHandler(async (req, res) => {
  const { payoutId, status, failureReason } = req.body;
  if (!payoutId || !status) {
    return res.status(400).json({ error: "Missing required fields: payoutId, status" });
  }

  try {
    let result;
    if (status === 'failed') {
      result = await payoutService.failPayout(payoutId, failureReason || 'Transaction cancelled by recipient bank');
    } else if (status === 'success') {
      result = await payoutService.completePayout(payoutId);
    } else {
      return res.status(400).json({ error: "Invalid status update. Only 'success' and 'failed' are simulated." });
    }
    res.json(result);
  } catch (error) {
    res.status(400).json({ error: error.message });
  }
}));

/**
 * POST /api/db/reset
 */
app.post('/api/db/reset', asyncHandler(async (req, res) => {
  const result = await db.reset();
  res.json(result);
}));

app.use((err, req, res, next) => {
  console.error('💥 Error in API Route:', err);
  res.status(500).json({ error: err.message || 'Internal Server Error' });
});

module.exports = app;
