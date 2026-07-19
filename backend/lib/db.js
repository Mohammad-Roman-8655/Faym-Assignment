const mongoose = require('mongoose');
const fs = require('fs');
const path = require('path');

let useMock = false;
let mockDbPath = path.join(process.cwd(), 'db.json');

// Memory storage for mock DB (especially for Vercel write-restricted environment)
let mockData = {
  users: [
    { _id: 'john_doe', name: 'John Doe', withdrawableBalance: 0, lastWithdrawalAt: null },
    { _id: 'jane_smith', name: 'Jane Smith', withdrawableBalance: 150, lastWithdrawalAt: null }
  ],
  sales: [
    { _id: 's1', userId: 'john_doe', brand: 'brand_1', status: 'pending', earning: 40, advancePayoutStatus: 'none', advancePaidAmount: 0, createdAt: new Date() },
    { _id: 's2', userId: 'john_doe', brand: 'brand_2', status: 'pending', earning: 40, advancePayoutStatus: 'none', advancePaidAmount: 0, createdAt: new Date() },
    { _id: 's3', userId: 'john_doe', brand: 'brand_3', status: 'pending', earning: 40, advancePayoutStatus: 'none', advancePaidAmount: 0, createdAt: new Date() }
  ],
  payouts: []
};

// Ensure mock db file exists if running locally
function initMockDb() {
  try {
    if (!fs.existsSync(mockDbPath)) {
      fs.writeFileSync(mockDbPath, JSON.stringify(mockData, null, 2));
    } else {
      const content = fs.readFileSync(mockDbPath, 'utf8');
      mockData = JSON.parse(content);
    }
  } catch (err) {
    console.warn("⚠️ Local JSON file storage unavailable (Vercel environment). Operating in-memory.");
  }
}

function saveMockDb() {
  try {
    fs.writeFileSync(mockDbPath, JSON.stringify(mockData, null, 2));
  } catch (err) {
    // Fail silently - Vercel serverless has a read-only filesystem
  }
}

// Connect to MongoDB
async function connectDB() {
  const uri = process.env.MONGODB_URI || 'mongodb://localhost:27017/payout_db';
  console.log(`🔌 Attempting to connect to MongoDB at: ${uri}`);
  try {
    mongoose.set('strictQuery', false);
    // Set connection timeout to 3s for fast fallback detection
    await mongoose.connect(uri, {
      serverSelectionTimeoutMS: 3000
    });
    console.log('✅ MongoDB connected successfully via Mongoose.');
    useMock = false;
  } catch (error) {
    console.warn('❌ MongoDB connection failed. Falling back to local JSON database (db.json) for easy evaluation!');
    useMock = true;
    initMockDb();
  }
}

// ==========================================
// Mongoose Models
// ==========================================
const UserSchema = new mongoose.Schema({
  _id: { type: String, required: true },
  name: { type: String, required: true },
  withdrawableBalance: { type: Number, default: 0 },
  lastWithdrawalAt: { type: Date, default: null }
});

const SaleSchema = new mongoose.Schema({
  userId: { type: String, ref: 'User', required: true, index: true },
  brand: { type: String, required: true },
  status: { type: String, enum: ['pending', 'approved', 'rejected'], default: 'pending' },
  earning: { type: Number, required: true },
  advancePayoutStatus: { type: String, enum: ['none', 'paid'], default: 'none' },
  advancePaidAmount: { type: Number, default: 0 },
  createdAt: { type: Date, default: Date.now },
  reconciledAt: { type: Date, default: null }
});

const PayoutSchema = new mongoose.Schema({
  userId: { type: String, ref: 'User', required: true, index: true },
  amount: { type: Number, required: true },
  type: { type: String, enum: ['advance', 'withdrawal'], required: true },
  status: { type: String, enum: ['pending', 'success', 'failed', 'cancelled'], default: 'pending' },
  initiatedAt: { type: Date, default: Date.now },
  completedAt: { type: Date, default: null },
  failureReason: { type: String, default: null }
});

const MongoUser = mongoose.models.User || mongoose.model('User', UserSchema);
const MongoSale = mongoose.models.Sale || mongoose.model('Sale', SaleSchema);
const MongoPayout = mongoose.models.Payout || mongoose.model('Payout', PayoutSchema);

// ==========================================
// Hybrid Model Client (API Wrapper)
// ==========================================
const db = {
  connect: connectDB,
  isMock: () => useMock,
  
  users: {
    find: async (query = {}) => {
      if (!useMock) return MongoUser.find(query);
      return mockData.users.filter(u => {
        for (let key in query) {
          if (u[key] !== query[key]) return false;
        }
        return true;
      });
    },
    findById: async (id) => {
      if (!useMock) return MongoUser.findById(id);
      return mockData.users.find(u => u._id === id) || null;
    },
    create: async (data) => {
      if (!useMock) return MongoUser.create(data);
      const user = { _id: data._id, name: data.name, withdrawableBalance: data.withdrawableBalance || 0, lastWithdrawalAt: data.lastWithdrawalAt || null };
      mockData.users.push(user);
      saveMockDb();
      return user;
    },
    save: async (userObj) => {
      if (!useMock) {
        if (typeof userObj.save === 'function') return userObj.save();
        return MongoUser.findByIdAndUpdate(userObj._id, userObj, { new: true });
      }
      const idx = mockData.users.findIndex(u => u._id === userObj._id);
      if (idx !== -1) {
        mockData.users[idx] = { ...mockData.users[idx], ...userObj };
      } else {
        mockData.users.push(userObj);
      }
      saveMockDb();
      return userObj;
    }
  },

  sales: {
    find: async (query = {}) => {
      if (!useMock) return MongoSale.find(query);
      return mockData.sales.filter(s => {
        for (let key in query) {
          if (s[key] !== query[key]) return false;
        }
        return true;
      });
    },
    findById: async (id) => {
      if (!useMock) return MongoSale.findById(id);
      return mockData.sales.find(s => s._id === id) || null;
    },
    create: async (data) => {
      if (!useMock) return MongoSale.create(data);
      const sale = {
        _id: data._id || 'sale_' + Math.random().toString(36).substring(2, 9),
        userId: data.userId,
        brand: data.brand,
        status: data.status || 'pending',
        earning: Number(data.earning),
        advancePayoutStatus: data.advancePayoutStatus || 'none',
        advancePaidAmount: Number(data.advancePaidAmount || 0),
        createdAt: data.createdAt || new Date(),
        reconciledAt: data.reconciledAt || null
      };
      mockData.sales.push(sale);
      saveMockDb();
      return sale;
    },
    save: async (saleObj) => {
      if (!useMock) {
        if (typeof saleObj.save === 'function') return saleObj.save();
        return MongoSale.findByIdAndUpdate(saleObj._id || saleObj.id, saleObj, { new: true });
      }
      const idx = mockData.sales.findIndex(s => s._id === saleObj._id);
      if (idx !== -1) {
        mockData.sales[idx] = { ...mockData.sales[idx], ...saleObj };
      }
      saveMockDb();
      return saleObj;
    },
    updateMany: async (query, update) => {
      if (!useMock) return MongoSale.updateMany(query, update);
      let count = 0;
      mockData.sales.forEach(s => {
        let match = true;
        for (let key in query) {
          if (s[key] !== query[key]) match = false;
        }
        if (match) {
          Object.assign(s, update);
          count++;
        }
      });
      saveMockDb();
      return { modifiedCount: count };
    }
  },

  payouts: {
    find: async (query = {}) => {
      if (!useMock) return MongoPayout.find(query).sort({ initiatedAt: -1 });
      const filtered = mockData.payouts.filter(p => {
        for (let key in query) {
          if (p[key] !== query[key]) return false;
        }
        return true;
      });
      return filtered.sort((a, b) => new Date(b.initiatedAt) - new Date(a.initiatedAt));
    },
    findById: async (id) => {
      if (!useMock) return MongoPayout.findById(id);
      return mockData.payouts.find(p => p._id === id) || null;
    },
    create: async (data) => {
      if (!useMock) return MongoPayout.create(data);
      const payout = {
        _id: data._id || 'payout_' + Math.random().toString(36).substring(2, 9),
        userId: data.userId,
        amount: Number(data.amount),
        type: data.type,
        status: data.status || 'pending',
        initiatedAt: data.initiatedAt || new Date(),
        completedAt: data.completedAt || null,
        failureReason: data.failureReason || null
      };
      mockData.payouts.push(payout);
      saveMockDb();
      return payout;
    },
    save: async (payoutObj) => {
      if (!useMock) {
        if (typeof payoutObj.save === 'function') return payoutObj.save();
        return MongoPayout.findByIdAndUpdate(payoutObj._id, payoutObj, { new: true });
      }
      const idx = mockData.payouts.findIndex(p => p._id === payoutObj._id);
      if (idx !== -1) {
        mockData.payouts[idx] = { ...mockData.payouts[idx], ...payoutObj };
      }
      saveMockDb();
      return payoutObj;
    }
  },

  reset: async () => {
    if (!useMock) {
      await MongoUser.deleteMany({});
      await MongoSale.deleteMany({});
      await MongoPayout.deleteMany({});
      
      // Seed Mongoose
      await MongoUser.create({ _id: 'john_doe', name: 'John Doe', withdrawableBalance: 0, lastWithdrawalAt: null });
      await MongoUser.create({ _id: 'jane_smith', name: 'Jane Smith', withdrawableBalance: 150, lastWithdrawalAt: null });
      await MongoSale.create({ userId: 'john_doe', brand: 'brand_1', status: 'pending', earning: 40, advancePayoutStatus: 'none', advancePaidAmount: 0 });
      await MongoSale.create({ userId: 'john_doe', brand: 'brand_2', status: 'pending', earning: 40, advancePayoutStatus: 'none', advancePaidAmount: 0 });
      await MongoSale.create({ userId: 'john_doe', brand: 'brand_3', status: 'pending', earning: 40, advancePayoutStatus: 'none', advancePaidAmount: 0 });
    } else {
      mockData.users = [
        { _id: 'john_doe', name: 'John Doe', withdrawableBalance: 0, lastWithdrawalAt: null },
        { _id: 'jane_smith', name: 'Jane Smith', withdrawableBalance: 150, lastWithdrawalAt: null }
      ];
      mockData.sales = [
        { _id: 's1', userId: 'john_doe', brand: 'brand_1', status: 'pending', earning: 40, advancePayoutStatus: 'none', advancePaidAmount: 0, createdAt: new Date() },
        { _id: 's2', userId: 'john_doe', brand: 'brand_2', status: 'pending', earning: 40, advancePayoutStatus: 'none', advancePaidAmount: 0, createdAt: new Date() },
        { _id: 's3', userId: 'john_doe', brand: 'brand_3', status: 'pending', earning: 40, advancePayoutStatus: 'none', advancePaidAmount: 0, createdAt: new Date() }
      ];
      mockData.payouts = [];
      saveMockDb();
    }
    return { success: true, message: 'Database reset to initial seed state.' };
  },

  getRawData: () => {
    if (useMock) return mockData;
    return null; // For Mongoose we would fetch dynamically
  }
};

module.exports = db;
