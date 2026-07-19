import React, { useState, useEffect, useRef } from 'react';
import { 
  DollarSign, 
  TrendingUp, 
  CheckCircle2, 
  XCircle, 
  AlertCircle, 
  Clock, 
  Database, 
  BookOpen, 
  Users, 
  RefreshCw, 
  Plus, 
  ArrowDownLeft, 
  Lock,
  Unlock,
  Shield,
  HelpCircle,
  Play
} from 'lucide-react';

const API_BASE = import.meta.env.VITE_API_URL || '';

export default function App() {
  const [activeTab, setActiveTab] = useState('user');
  const [userId, setUserId] = useState('john_doe');
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(false);
  
  // Form States
  const [withdrawAmount, setWithdrawAmount] = useState('');
  const [newSaleEarning, setNewSaleEarning] = useState('');
  const [newSaleBrand, setNewSaleBrand] = useState('brand_1');
  const [newSaleUserId, setNewSaleUserId] = useState('john_doe');

  // Cooldown Countdown State
  const [remainingTime, setRemainingTime] = useState(0);
  const timerRef = useRef(null);

  // Toast Notifications
  const [toasts, setToasts] = useState([]);

  const addToast = (message, type = 'success') => {
    const id = Date.now() + Math.random().toString(36).substring(2, 5);
    setToasts(prev => [...prev, { id, message, type }]);
    setTimeout(() => {
      removeToast(id);
    }, 4000);
  };

  const removeToast = (id) => {
    setToasts(prev => prev.filter(t => t.id !== id));
  };

  // Fetch Dashboard Data
  const fetchDashboard = async (selectedUser = userId) => {
    try {
      setLoading(true);
      const res = await fetch(`${API_BASE}/api/dashboard?userId=${selectedUser}`);
      const result = await res.json();
      setData(result);
      
      // Update cooldown timer if user is restricted
      if (result.user && result.user.eligibility && !result.user.eligibility.eligible) {
        setRemainingTime(result.user.eligibility.remainingMs);
      } else {
        setRemainingTime(0);
      }
    } catch (error) {
      console.error("Error fetching dashboard:", error);
      addToast("Failed to fetch dashboard data. Make sure backend is running.", "error");
    } finally {
      setLoading(false);
    }
  };

  // Setup Cooldown Timer
  useEffect(() => {
    if (remainingTime > 0) {
      if (timerRef.current) clearInterval(timerRef.current);
      timerRef.current = setInterval(() => {
        setRemainingTime(prev => {
          if (prev <= 1000) {
            clearInterval(timerRef.current);
            // Refresh dashboard to unlock UI
            fetchDashboard(userId);
            return 0;
          }
          return prev - 1000;
        });
      }, 1000);
    }
    return () => {
      if (timerRef.current) clearInterval(timerRef.current);
    };
  }, [remainingTime, userId]);

  useEffect(() => {
    fetchDashboard(userId);
  }, [userId]);

  // Format Milliseconds to HH:MM:SS
  const formatTime = (ms) => {
    if (ms <= 0) return "00:00:00";
    const totalSecs = Math.floor(ms / 1000);
    const hours = Math.floor(totalSecs / 3600);
    const minutes = Math.floor((totalSecs % 3600) / 60);
    const seconds = totalSecs % 60;
    
    return [
      hours.toString().padStart(2, '0'),
      minutes.toString().padStart(2, '0'),
      seconds.toString().padStart(2, '0')
    ].join(':');
  };

  // API Call: Initiate Withdrawal
  const handleWithdraw = async (e) => {
    e.preventDefault();
    if (!withdrawAmount || Number(withdrawAmount) <= 0) {
      addToast("Please enter a valid amount.", "error");
      return;
    }

    try {
      const res = await fetch(`${API_BASE}/api/withdraw`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ userId, amount: Number(withdrawAmount) })
      });
      const result = await res.json();
      
      if (!res.ok) {
        throw new Error(result.error || "Withdrawal failed.");
      }

      addToast(`Withdrawal of ₹${withdrawAmount} initiated!`, "success");
      setWithdrawAmount('');
      fetchDashboard(userId);
    } catch (err) {
      addToast(err.message, "error");
    }
  };

  // API Call: Create Sale
  const handleCreateSale = async (e) => {
    e.preventDefault();
    if (!newSaleEarning || Number(newSaleEarning) <= 0) {
      addToast("Please enter a positive earning amount.", "error");
      return;
    }

    try {
      const res = await fetch(`${API_BASE}/api/sales`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          userId: newSaleUserId,
          brand: newSaleBrand,
          earning: Number(newSaleEarning)
        })
      });
      
      if (!res.ok) throw new Error("Failed to create sale.");
      
      addToast(`Sale added for user '${newSaleUserId}' successfully!`, "success");
      setNewSaleEarning('');
      fetchDashboard(userId);
    } catch (err) {
      addToast(err.message, "error");
    }
  };

  // API Call: Trigger Advance Payout Job
  const triggerAdvancePayoutJob = async () => {
    try {
      const res = await fetch(`${API_BASE}/api/jobs/advance-payout`, { method: 'POST' });
      const result = await res.json();
      if (!res.ok) throw new Error("Advance payout job failed.");
      
      if (result.processedSalesCount > 0) {
        addToast(`Advance Job ran: Paid out ₹${result.totalAdvancePaid} for ${result.processedSalesCount} sales.`, "success");
      } else {
        addToast("Advance Job ran: No pending sales found eligible for advance.", "warning");
      }
      fetchDashboard(userId);
    } catch (err) {
      addToast(err.message, "error");
    }
  };

  // API Call: Reconcile Sale (Approve/Reject)
  const handleReconcile = async (saleId, status) => {
    try {
      const res = await fetch(`${API_BASE}/api/sales/reconcile`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ saleId, status })
      });
      const result = await res.json();
      
      if (!res.ok) throw new Error(result.error || "Reconciliation failed.");
      
      if (status === 'approved') {
        addToast(`Sale reconciled: APPROVED. Paid ₹${result.finalAdjustment} (after advance).`, "success");
      } else {
        addToast(`Sale reconciled: REJECTED. Deducted ₹${Math.abs(result.finalAdjustment)} advance paid.`, "warning");
      }
      fetchDashboard(userId);
    } catch (err) {
      addToast(err.message, "error");
    }
  };

  // API Call: Simulate Payout Status (Success/Failure)
  const simulatePayoutStatus = async (payoutId, newStatus) => {
    try {
      const res = await fetch(`${API_BASE}/api/payouts/update-status`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          payoutId,
          status: newStatus,
          failureReason: newStatus === 'failed' ? 'Simulated Bank Network Outage' : null
        })
      });
      
      const result = await res.json();
      if (!res.ok) throw new Error(result.error || "Simulation failed.");
      
      if (newStatus === 'failed') {
        addToast("Transaction Failed: Funds credited back & 24h lock released!", "error");
      } else {
        addToast("Transaction completed successfully!", "success");
      }
      fetchDashboard(userId);
    } catch (err) {
      addToast(err.message, "error");
    }
  };

  // API Call: Database Reset
  const handleResetDb = async () => {
    try {
      const res = await fetch(`${API_BASE}/api/db/reset`, { method: 'POST' });
      const result = await res.json();
      addToast(result.message, "success");
      fetchDashboard(userId);
    } catch (err) {
      addToast("Failed to reset database", "error");
    }
  };

  return (
    <div className="app-container">
      {/* Toast Notifier */}
      <div className="toast-container">
        {toasts.map(t => (
          <div key={t.id} className={`toast ${t.type}`}>
            <span>{t.message}</span>
            <button className="toast-close" onClick={() => removeToast(t.id)}>&times;</button>
          </div>
        ))}
      </div>

      {/* Header */}
      <header>
        <div className="logo-section">
          <div className="logo-icon">
            <Shield size={22} />
          </div>
          <div>
            <h1>PayAffiliate</h1>
            <span style={{ fontSize: '0.7rem', color: 'var(--text-muted)' }}>LLD Assignment Sandbox</span>
          </div>
        </div>

        <div className="header-meta">
          {data && (
            <div className={`db-badge ${data.dbStatus.includes('Mock') ? 'mock' : ''}`}>
              <Database size={12} />
              <span>DB: {data.dbStatus}</span>
            </div>
          )}

          <div className="user-selector">
            <label style={{ fontSize: '0.75rem', marginRight: '0.5rem', color: 'var(--text-secondary)' }}>Acting User:</label>
            <select value={userId} onChange={(e) => setUserId(e.target.value)}>
              <option value="john_doe">john_doe (John Doe)</option>
              <option value="jane_smith">jane_smith (Jane Smith)</option>
              <option value="temp_user">temp_user (Temporary Tester)</option>
            </select>
          </div>

          <button className="btn btn-secondary btn-sm" onClick={handleResetDb} title="Restore seeded database for grading verification">
            <RefreshCw size={14} />
            <span>Reset DB</span>
          </button>
        </div>
      </header>

      {/* Tabs */}
      <nav className="tabs-nav">
        <button className={`tab-btn ${activeTab === 'user' ? 'active' : ''}`} onClick={() => setActiveTab('user')}>
          User Portal
        </button>
        <button className={`tab-btn ${activeTab === 'admin' ? 'active' : ''}`} onClick={() => setActiveTab('admin')}>
          Admin Command Center
        </button>
        <button className={`tab-btn ${activeTab === 'db' ? 'active' : ''}`} onClick={() => setActiveTab('db')}>
          Live MongoDB Viewer
        </button>
        <button className={`tab-btn ${activeTab === 'lld' ? 'active' : ''}`} onClick={() => setActiveTab('lld')}>
          LLD Design Docs
        </button>
      </nav>

      {/* Main Content */}
      <main className="main-content">
        
        {loading && !data && (
          <div className="empty-state">
            <RefreshCw className="simulating-dot" size={32} />
            <p>Loading application state...</p>
          </div>
        )}

        {data && (
          <>
            {/* User Info & Balance Bar (Rendered on User Tab) */}
            {activeTab === 'user' && (
              <>
                <div className="metrics-grid">
                  <div className="metric-card withdrawable">
                    <div className="metric-info">
                      <h3>Withdrawable Balance</h3>
                      <div className="metric-value">₹{data.user.withdrawableBalance.toLocaleString('en-IN', { minimumFractionDigits: 2 })}</div>
                    </div>
                    <div className="metric-icon">
                      <DollarSign size={24} />
                    </div>
                  </div>

                  <div className="metric-card pending">
                    <div className="metric-info">
                      <h3>Pending Sales Value</h3>
                      <div className="metric-value">₹{data.aggregates.totalPendingEarnings.toLocaleString('en-IN', { minimumFractionDigits: 2 })}</div>
                    </div>
                    <div className="metric-icon">
                      <TrendingUp size={24} />
                    </div>
                  </div>

                  <div className="metric-card advance">
                    <div className="metric-info">
                      <h3>Advance Received (10%)</h3>
                      <div className="metric-value">₹{data.aggregates.totalAdvancePaid.toLocaleString('en-IN', { minimumFractionDigits: 2 })}</div>
                    </div>
                    <div className="metric-icon">
                      <CheckCircle2 size={24} />
                    </div>
                  </div>

                  <div className="metric-card adjustments">
                    <div className="metric-info">
                      <h3>Rejected Adjustments</h3>
                      <div className="metric-value">₹{data.aggregates.totalAdjustments.toLocaleString('en-IN', { minimumFractionDigits: 2 })}</div>
                    </div>
                    <div className="metric-icon">
                      <XCircle size={24} />
                    </div>
                  </div>
                </div>

                <div className="dashboard-grid">
                  {/* Left Column: Sales and Payouts */}
                  <div className="left-column">
                    {/* Sales Table */}
                    <div className="card">
                      <div className="card-header">
                        <h2>My Affiliate Sales</h2>
                        <span style={{ fontSize: '0.8rem', color: 'var(--text-secondary)' }}>
                          Total Sales Count: {data.sales.length}
                        </span>
                      </div>
                      
                      {data.sales.length === 0 ? (
                        <div className="empty-state">
                          <p>No sales registered. Go to Admin Command Center to simulate a sale purchase.</p>
                        </div>
                      ) : (
                        <div className="table-wrapper">
                          <table>
                            <thead>
                              <tr>
                                <th>Sale ID</th>
                                <th>Brand</th>
                                <th>Status</th>
                                <th>Earning</th>
                                <th>Advance Status</th>
                                <th>Advance Paid</th>
                              </tr>
                            </thead>
                            <tbody>
                              {data.sales.map((sale) => (
                                <tr key={sale._id || sale.id}>
                                  <td style={{ fontFamily: 'monospace', fontSize: '0.8rem' }}>{sale._id || sale.id}</td>
                                  <td><strong>{sale.brand}</strong></td>
                                  <td>
                                    <span className={`badge ${sale.status}`}>
                                      {sale.status}
                                    </span>
                                  </td>
                                  <td>₹{sale.earning}</td>
                                  <td>
                                    <span className={`badge ${sale.advancePayoutStatus === 'paid' ? 'success' : 'pending'}`}>
                                      {sale.advancePayoutStatus}
                                    </span>
                                  </td>
                                  <td>₹{sale.advancePaidAmount}</td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      )}
                    </div>

                    {/* Payouts Table */}
                    <div className="card">
                      <div className="card-header">
                        <h2>Payout & Withdrawal History</h2>
                      </div>
                      
                      {data.payouts.length === 0 ? (
                        <div className="empty-state">
                          <p>No payouts or withdrawals initiated yet.</p>
                        </div>
                      ) : (
                        <div className="table-wrapper">
                          <table>
                            <thead>
                              <tr>
                                <th>Txn ID</th>
                                <th>Date</th>
                                <th>Type</th>
                                <th>Amount</th>
                                <th>Status</th>
                                <th>Details / Simulation Recovery</th>
                              </tr>
                            </thead>
                            <tbody>
                              {data.payouts.map((payout) => (
                                <tr key={payout._id || payout.id}>
                                  <td style={{ fontFamily: 'monospace', fontSize: '0.8rem' }}>{payout._id || payout.id}</td>
                                  <td style={{ fontSize: '0.8rem', color: 'var(--text-secondary)' }}>
                                    {new Date(payout.initiatedAt).toLocaleString()}
                                  </td>
                                  <td>
                                    <span style={{ 
                                      textTransform: 'capitalize', 
                                      fontWeight: '600', 
                                      color: payout.type === 'withdrawal' ? 'var(--color-brand)' : 'var(--color-success)' 
                                    }}>
                                      {payout.type}
                                    </span>
                                  </td>
                                  <td style={{ fontWeight: '600' }}>₹{payout.amount}</td>
                                  <td>
                                    <span className={`badge ${payout.status}`}>
                                      {payout.status}
                                    </span>
                                  </td>
                                  <td>
                                    {payout.status === 'failed' && (
                                      <div style={{ fontSize: '0.8rem', color: 'var(--color-danger)', maxWidth: '250px' }}>
                                        <strong>Refunded:</strong> {payout.failureReason}
                                      </div>
                                    )}
                                    {payout.status === 'pending' && payout.type === 'withdrawal' && (
                                      <div style={{ display: 'flex', gap: '0.4rem' }}>
                                        <button className="btn btn-success btn-sm" onClick={() => simulatePayoutStatus(payout._id || payout.id, 'success')}>
                                          Approve Txn
                                        </button>
                                        <button className="btn btn-danger btn-sm" onClick={() => simulatePayoutStatus(payout._id || payout.id, 'failed')}>
                                          Fail Txn
                                        </button>
                                      </div>
                                    )}
                                    {payout.status === 'success' && payout.type === 'withdrawal' && (
                                      <button 
                                        className="btn btn-danger btn-sm" 
                                        style={{ fontSize: '0.75rem', padding: '0.2rem 0.5rem' }}
                                        onClick={() => simulatePayoutStatus(payout._id || payout.id, 'failed')}
                                        title="Simulates bank declining transfer after payout succeeded, triggering the recovery flow"
                                      >
                                        Simulate Payout Failure (Recovery)
                                      </button>
                                    )}
                                    {payout.type === 'advance' && (
                                      <span style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>Automated System Job Payout</span>
                                    )}
                                  </td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Right Column: Actions / Withdrawal Locking */}
                  <div className="right-column">
                    <div className="card">
                      <div className="card-header">
                        <h2>Withdraw Earnings</h2>
                      </div>
                      
                      {!data.user.eligibility.eligible && remainingTime > 0 && (
                        <div className="withdrawal-lock-banner">
                          <Lock size={32} style={{ color: 'var(--color-warning)', flexShrink: 0 }} />
                          <div>
                            <strong>Withdrawal Locked</strong>
                            <p>You can make only 1 manual withdrawal every 24 hours. Cool-down ends in:</p>
                            <div className="lock-timer">{formatTime(remainingTime)}</div>
                            <span style={{ fontSize: '0.75rem', color: 'var(--text-muted)', display: 'block', marginTop: '0.25rem' }}>
                              Last withdrawal: {new Date(data.user.lastWithdrawalAt).toLocaleString()}
                            </span>
                          </div>
                        </div>
                      )}

                      {data.user.eligibility.eligible && (
                        <div className="withdrawal-lock-banner" style={{ background: 'rgba(16, 185, 129, 0.08)', border: '1px solid rgba(16, 185, 129, 0.2)' }}>
                          <Unlock size={24} style={{ color: 'var(--color-success)', flexShrink: 0 }} />
                          <div>
                            <strong style={{ color: 'var(--color-success)' }}>Eligible for Withdrawal</strong>
                            <p style={{ fontSize: '0.75rem', color: 'var(--text-secondary)' }}>You haven't initiated a withdrawal in the last 24 hours.</p>
                          </div>
                        </div>
                      )}

                      <form onSubmit={handleWithdraw}>
                        <div className="form-group">
                          <label>Withdrawal Amount (₹)</label>
                          <input 
                            type="number" 
                            placeholder="Enter amount to withdraw"
                            value={withdrawAmount}
                            onChange={(e) => setWithdrawAmount(e.target.value)}
                            min="1"
                            step="0.01"
                            disabled={!data.user.eligibility.eligible || data.user.withdrawableBalance <= 0}
                          />
                          <div className="form-note">
                            Max withdrawable: ₹{data.user.withdrawableBalance}
                          </div>
                        </div>

                        <button 
                          type="submit" 
                          className="btn" 
                          style={{ width: '100%' }}
                          disabled={!data.user.eligibility.eligible || data.user.withdrawableBalance <= 0 || !withdrawAmount}
                        >
                          <ArrowDownLeft size={16} />
                          <span>Initiate Withdrawal</span>
                        </button>
                      </form>
                    </div>

                    <div className="card" style={{ borderLeft: '4px solid var(--color-brand)' }}>
                      <h3 style={{ fontSize: '1rem', marginBottom: '0.5rem', color: 'var(--color-brand)', display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
                        <HelpCircle size={16} />
                        Testing Guide
                      </h3>
                      <p style={{ fontSize: '0.8rem', color: 'var(--text-secondary)', lineHeight: '1.5' }}>
                        To test the <strong>Failed Payout Recovery</strong> requirements:
                        <ol style={{ paddingLeft: '1.25rem', marginTop: '0.5rem' }}>
                          <li style={{ marginBottom: '0.35rem' }}>Initiate a withdrawal of some funds (e.g. ₹10). Your balance will deduct and the 24h lock will activate.</li>
                          <li style={{ marginBottom: '0.35rem' }}>Look at <i>Payout & Withdrawal History</i> below, and click <strong>Simulate Payout Failure</strong> on the withdrawal.</li>
                          <li>You will see the ₹10 credited back instantly and the <strong>Withdrawal Lock</strong> cleared immediately, allowing you to withdraw again!</li>
                        </ol>
                      </p>
                    </div>
                  </div>
                </div>
              </>
            )}

            {/* Admin Command Center */}
            {activeTab === 'admin' && (
              <div className="dashboard-grid" style={{ gridTemplateColumns: '1.2fr 2fr' }}>
                {/* Left side form */}
                <div className="left-column">
                  <div className="card">
                    <div className="card-header">
                      <h2>Create New Sale</h2>
                    </div>
                    <form onSubmit={handleCreateSale}>
                      <div className="form-group">
                        <label>Associate to User</label>
                        <select value={newSaleUserId} onChange={(e) => setNewSaleUserId(e.target.value)}>
                          <option value="john_doe">john_doe (John Doe)</option>
                          <option value="jane_smith">jane_smith (Jane Smith)</option>
                          <option value="temp_user">temp_user (Temporary Tester)</option>
                        </select>
                      </div>

                      <div className="form-group">
                        <label>Brand / Merchant</label>
                        <select value={newSaleBrand} onChange={(e) => setNewSaleBrand(e.target.value)}>
                          <option value="brand_1">brand_1</option>
                          <option value="brand_2">brand_2</option>
                          <option value="brand_3">brand_3</option>
                        </select>
                      </div>

                      <div className="form-group">
                        <label>Earning Amount (₹)</label>
                        <input 
                          type="number" 
                          placeholder="e.g. 40"
                          value={newSaleEarning}
                          onChange={(e) => setNewSaleEarning(e.target.value)}
                          min="1"
                        />
                        <div className="form-note">
                          Initial status is set to 'pending'. This sale becomes eligible for a 10% advance payout.
                        </div>
                      </div>

                      <button type="submit" className="btn" style={{ width: '100%' }}>
                        <Plus size={16} />
                        <span>Insert Sale Record</span>
                      </button>
                    </form>
                  </div>

                  <div className="card" style={{ borderLeft: '4px solid var(--color-success)' }}>
                    <div className="card-header">
                      <h2>Advance Payout Cron</h2>
                    </div>
                    <p style={{ fontSize: '0.85rem', color: 'var(--text-secondary)', marginBottom: '1.25rem', lineHeight: '1.5' }}>
                      Run the system background job to calculate and transfer the 10% Advance Payout for all pending sales that have never received one.
                    </p>
                    <button className="btn btn-success" style={{ width: '100%' }} onClick={triggerAdvancePayoutJob}>
                      <Play size={16} />
                      <span>Execute Advance Payout Job</span>
                    </button>
                  </div>
                </div>

                {/* Right side overall reconciliation tables */}
                <div className="right-column">
                  <div className="card">
                    <div className="card-header">
                      <h2>Sales Reconciliator</h2>
                      <span style={{ fontSize: '0.85rem', color: 'var(--text-secondary)' }}>
                        Shows all system sales across all users
                      </span>
                    </div>

                    {data.admin.allSales.length === 0 ? (
                      <div className="empty-state">
                        <p>No sales registered in database.</p>
                      </div>
                    ) : (
                      <div className="table-wrapper">
                        <table>
                          <thead>
                            <tr>
                              <th>Sale ID</th>
                              <th>User</th>
                              <th>Brand</th>
                              <th>Status</th>
                              <th>Earnings</th>
                              <th>Adv. Paid</th>
                              <th>Reconciliation Action</th>
                            </tr>
                          </thead>
                          <tbody>
                            {data.admin.allSales.map((sale) => (
                              <tr key={sale._id || sale.id}>
                                <td style={{ fontFamily: 'monospace', fontSize: '0.8rem' }}>{sale._id || sale.id}</td>
                                <td><span style={{ fontSize: '0.8rem', color: 'var(--text-secondary)' }}>{sale.userId}</span></td>
                                <td><strong>{sale.brand}</strong></td>
                                <td>
                                  <span className={`badge ${sale.status}`}>
                                    {sale.status}
                                  </span>
                                </td>
                                <td>₹{sale.earning}</td>
                                <td>₹{sale.advancePaidAmount}</td>
                                <td>
                                  {sale.status === 'pending' ? (
                                    <div style={{ display: 'flex', gap: '0.35rem' }}>
                                      <button 
                                        className="btn btn-success btn-sm" 
                                        style={{ fontSize: '0.75rem', padding: '0.2rem 0.4rem' }}
                                        onClick={() => handleReconcile(sale._id || sale.id, 'approved')}
                                      >
                                        Approve
                                      </button>
                                      <button 
                                        className="btn btn-danger btn-sm" 
                                        style={{ fontSize: '0.75rem', padding: '0.2rem 0.4rem' }}
                                        onClick={() => handleReconcile(sale._id || sale.id, 'rejected')}
                                      >
                                        Reject
                                      </button>
                                    </div>
                                  ) : (
                                    <span style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>
                                      Reconciled
                                    </span>
                                  )}
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    )}
                  </div>

                  <div className="card">
                    <div className="card-header">
                      <h2>User Registry</h2>
                    </div>
                    <div className="table-wrapper">
                      <table>
                        <thead>
                          <tr>
                            <th>User ID</th>
                            <th>Name</th>
                            <th>Withdrawable Balance</th>
                            <th>Last Withdrawal Lock</th>
                          </tr>
                        </thead>
                        <tbody>
                          {data.admin.allUsers.map((user) => (
                            <tr key={user._id}>
                              <td style={{ fontFamily: 'monospace' }}>{user._id}</td>
                              <td><strong>{user.name}</strong></td>
                              <td style={{ color: user.withdrawableBalance < 0 ? 'var(--color-danger)' : 'inherit', fontWeight: '600' }}>
                                ₹{user.withdrawableBalance}
                              </td>
                              <td style={{ fontSize: '0.8rem', color: 'var(--text-secondary)' }}>
                                {user.lastWithdrawalAt ? new Date(user.lastWithdrawalAt).toLocaleString() : 'Unlocked'}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                </div>
              </div>
            )}

            {/* Live Database Viewer */}
            {activeTab === 'db' && (
              <div>
                <div className="card" style={{ borderBottom: '2px solid var(--color-brand)', marginBottom: '1.5rem' }}>
                  <h2 style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                    <Database size={20} color="var(--color-brand)" />
                    Live MongoDB Collections (Mock persistence sandbox)
                  </h2>
                  <p style={{ fontSize: '0.85rem', color: 'var(--text-secondary)', marginTop: '0.5rem' }}>
                    This tab queries the backend directly and displays the database records in JSON formats.
                    It lets you verify exactly how the schema properties (like <code>advancePayoutStatus</code> and <code>withdrawableBalance</code>) evolve after each simulation.
                  </p>
                </div>
                
                <div className="db-viewer">
                  <div className="db-collection-card">
                    <div className="db-collection-title">
                      <h3>users Collection</h3>
                      <span className="db-collection-count">{data.admin.allUsers.length} documents</span>
                    </div>
                    <div className="db-code-view">
                      {JSON.stringify(data.admin.allUsers, null, 2)}
                    </div>
                  </div>

                  <div className="db-collection-card">
                    <div className="db-collection-title">
                      <h3>sales Collection</h3>
                      <span className="db-collection-count">{data.admin.allSales.length} documents</span>
                    </div>
                    <div className="db-code-view">
                      {JSON.stringify(data.admin.allSales, null, 2)}
                    </div>
                  </div>

                  <div className="db-collection-card">
                    <div className="db-collection-title">
                      <h3>payouts Collection</h3>
                      <span className="db-collection-count">{data.payouts.length} documents</span>
                    </div>
                    <div className="db-code-view">
                      {JSON.stringify(data.payouts, null, 2)}
                    </div>
                  </div>
                </div>
              </div>
            )}

            {/* LLD Design Docs */}
            {activeTab === 'lld' && (
              <div className="explainer-container">
                <div className="explainer-section">
                  <h2>System Architecture</h2>
                  
                  <h3>1. Tech Stack Overview</h3>
                  <p>
                    The application is built on a <strong>Node.js/Express</strong> backend and a <strong>React (Vite)</strong> frontend.
                    Database models are defined and structured using <strong>Mongoose (MongoDB)</strong>. To ease local grading, the database connection is modularized to support dynamic local JSON persistence if a live MongoDB instance isn't detected.
                  </p>

                  <h3>2. Collection Schemas</h3>
                  <ul>
                    <li>
                      <strong>Users:</strong> Represents affiliate marketers. Holds state for <code>withdrawableBalance</code> and a <code>lastWithdrawalAt</code> date which operates as the 24-hour lock mechanism.
                    </li>
                    <li>
                      <strong>Sales:</strong> Holds transaction earnings, current brand, <code>status</code> (pending, approved, rejected), and flags tracking advance payouts (<code>advancePayoutStatus</code>: none/paid, and <code>advancePaidAmount</code>).
                    </li>
                    <li>
                      <strong>Payouts:</strong> Records ledger payouts and manual withdrawals. Holds states <code>type</code> (advance/withdrawal) and <code>status</code> (pending, success, failed).
                    </li>
                  </ul>

                  <h3>3. Database Indexes</h3>
                  <p>
                    For performance at scale, the database defines compound query indexes on:
                    <ul>
                      <li><code>sales: {`{ userId: 1, status: 1 }`}</code> for dashboard stats retrieval.</li>
                      <li><code>sales: {`{ status: 1, advancePayoutStatus: 1 }`}</code> for cron job queries.</li>
                      <li><code>payouts: {`{ userId: 1, initiatedAt: -1 }`}</code> for user transaction logs.</li>
                    </ul>
                  </p>
                </div>

                <div className="explainer-section">
                  <h2>Core Logic & Trade-offs</h2>
                  
                  <h3>1. 10% Advance Payout Rule</h3>
                  <p>
                    Calculated as <code>earnings &times; 0.10</code> when a background job executes. 
                    To ensure <strong>idempotency</strong>, the job transitions <code>advancePayoutStatus</code> from <code>'none'</code> to <code>'paid'</code> in an atomic query. Even if the job runs multiple times or in parallel, sales marked <code>'paid'</code> are excluded.
                  </p>

                  <h3>2. Reconciliation Payout Calculations</h3>
                  <p>
                    Upon admin reconciliation, sales move from <code>pending</code> to either <code>approved</code> or <code>rejected</code>:
                  </p>
                  <ul>
                    <li>
                      <strong>Approved Case:</strong> User receives the remaining balance: <br />
                      <code>remaining_payout = earnings - advance_paid_amount</code>
                    </li>
                    <li>
                      <strong>Rejected Case:</strong> User has already been paid the advance but the sale was revoked. The balance is adjusted downward:<br />
                      <code>balance_adjustment = -advance_paid_amount</code>
                    </li>
                  </ul>

                  <h3>3. Failed Payout Recovery Flow</h3>
                  <p>
                    If a manual withdrawal fails (either rejected or bank timeout), lockups are released:
                    <ol>
                      <li>The failed payout amount is credited back directly to the user's <code>withdrawableBalance</code>.</li>
                      <li>The user's <code>lastWithdrawalAt</code> lock is reset to <code>null</code>. This clears the 24-hour limit immediately for this transaction retry, preventing frustrating lockout edge cases.</li>
                    </ol>
                  </p>
                </div>
              </div>
            )}
          </>
        )}
      </main>
    </div>
  );
}
