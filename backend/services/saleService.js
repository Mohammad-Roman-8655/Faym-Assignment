const db = require('../lib/db');
const userService = require('./userService');

class SaleService {
  async createSale(saleData) {
    const { userId, brand, earning } = saleData;
    
    if (!userId || !brand || earning === undefined || earning <= 0) {
      throw new Error("Invalid sale data. userId, brand, and positive earning are required.");
    }

    let user = await db.users.findById(userId);
    if (!user) {
      await db.users.create({ _id: userId, name: userId.replace('_', ' ') });
    }

    const sale = await db.sales.create({
      userId,
      brand,
      earning: Number(earning),
      status: 'pending',
      advancePayoutStatus: 'none',
      advancePaidAmount: 0,
      createdAt: new Date()
    });

    return sale;
  }

  async processAdvancePayouts() {
    const eligibleSales = await db.sales.find({
      status: 'pending',
      advancePayoutStatus: 'none'
    });

    if (eligibleSales.length === 0) {
      return {
        message: 'No pending sales eligible for advance payout.',
        processedSalesCount: 0,
        totalAdvancePaid: 0
      };
    }

    const userPayoutMap = {};
    for (const sale of eligibleSales) {
      const uId = sale.userId;
      if (!userPayoutMap[uId]) {
        userPayoutMap[uId] = {
          sales: [],
          totalAdvance: 0
        };
      }
      const advance = Number((sale.earning * 0.10).toFixed(2));
      userPayoutMap[uId].sales.push({ sale, advance });
      userPayoutMap[uId].totalAdvance += advance;
    }

    const results = [];
    let grandTotalPaid = 0;

    for (const userId in userPayoutMap) {
      const { sales, totalAdvance } = userPayoutMap[userId];
      const roundedTotalAdvance = Number(totalAdvance.toFixed(2));

      for (const item of sales) {
        const sale = item.sale;
        sale.advancePayoutStatus = 'paid';
        sale.advancePaidAmount = item.advance;
        await db.sales.save(sale);
      }

      await userService.updateBalance(userId, roundedTotalAdvance);

      const payout = await db.payouts.create({
        userId,
        amount: roundedTotalAdvance,
        type: 'advance',
        status: 'success',
        completedAt: new Date()
      });

      grandTotalPaid += roundedTotalAdvance;
      results.push({
        userId,
        amount: roundedTotalAdvance,
        salesCount: sales.length,
        payoutId: payout._id
      });
    }

    return {
      message: 'Advance payout job completed successfully.',
      processedSalesCount: eligibleSales.length,
      totalAdvancePaid: Number(grandTotalPaid.toFixed(2)),
      details: results
    };
  }

  async reconcileSale(saleId, status) {
    if (!['approved', 'rejected'].includes(status)) {
      throw new Error("Invalid status. Reconciled status must be either 'approved' or 'rejected'.");
    }

    const sale = await db.sales.findById(saleId);
    if (!sale) {
      throw new Error(`Sale with ID ${saleId} not found.`);
    }

    if (sale.status !== 'pending') {
      throw new Error(`Sale is already reconciled with status '${sale.status}'.`);
    }

    const userId = sale.userId;
    const earning = sale.earning;
    const advancePaid = sale.advancePaidAmount;
    let finalAdjustment = 0;

    if (status === 'approved') {
      finalAdjustment = Number((earning - advancePaid).toFixed(2));
    } else {
      finalAdjustment = Number((-advancePaid).toFixed(2));
    }

    await userService.updateBalance(userId, finalAdjustment);

    sale.status = status;
    sale.reconciledAt = new Date();
    await db.sales.save(sale);

    return {
      saleId,
      userId,
      earning,
      status,
      advancePaid,
      finalAdjustment,
      brand: sale.brand
    };
  }
}

module.exports = new SaleService();
