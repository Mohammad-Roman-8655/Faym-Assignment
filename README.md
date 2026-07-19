# PayAffiliate - Affiliate Payout Management System (LLD Assignment)

A comprehensive Low-Level Design (LLD) and working full-stack implementation of a User Payout Management System for affiliate sales. 

This project is built using a decoupled architecture:
*   **Frontend**: React (SPA built with Vite, styled with premium Vanilla CSS modules).
*   **Backend**: Node.js & Express REST API.
*   **Database**: MongoDB (via Mongoose ODM) with indexing. Includes a dynamic fallback to local file persistence (`db.json`) if MongoDB isn't running, making it 100% plug-and-play for graders.

---

## Key Features

1.  **Advance Payout Job (10% Rule)**: Safely calculates and transfers 10% of pending sale earnings as an advance. The process is idempotent (double-payouts are prevented even if run multiple times).
2.  **Reconciliation Engine**: Admin approves/rejects sales, distributing payouts:
    *   *Approved Sale*: Pays out remaining earnings (`earnings - advance`).
    *   *Rejected Sale*: Deducts already-paid advances from the user's withdrawable balance (`-advance`), supporting negative ledger adjustments.
3.  **24-Hour Withdrawal Restriction**: Limits manual user withdrawals to once every 24 hours.
4.  **Failed Payout Recovery Flow**: Automatically catches failed/cancelled payouts, refunds the amount back to the user's withdrawable balance, and clears the 24-hour lock immediately so they can retry without waiting.
5.  **Live Database Collection Explorer**: Real-time JSON document viewer in the UI showing the state of database collections as operations occur.
6.  **Interactive LLD Sandbox**: Visual representation of the LLD rules, schemas, and flowcharts right in the application.

---

## 1. System LLD & Folder Structure

```
├── backend/
│   ├── api/                  # API entry point (Express app exported for Vercel)
│   │   └── index.js          # REST Controllers & Route Handlers
│   ├── lib/                  # Database connectivity client
│   │   └── db.js             # Mongoose schemas & JSON storage fallback logic
│   ├── services/             # LLD Domain logic classes
│   │   ├── userService.js    # User operations, balances, & withdrawal locks
│   │   ├── saleService.js    # Sale registration, advance payouts, & reconciliation
│   │   └── payoutService.js  # Withdrawal initiation & failed recovery handler
│   ├── scripts/
│   │   └── run-tests.js      # Automated unit tests testing LLD business rules
│   ├── vercel.json           # Vercel serverless routing configuration
│   ├── server.js             # Standalone Express runner (port 5000)
│   └── package.json          # Node API dependencies
│
├── frontend/
│   ├── src/                  # React dashboard codebase
│   │   ├── App.jsx           # Main UI controller & dashboard panels
│   │   ├── main.jsx          # React app DOM launcher
│   │   └── index.css         # Custom Vanilla CSS design & typography theme
│   ├── index.html            # Vite HTML template
│   ├── vite.config.js        # Vite compilation & backend proxying (5173 -> 5000)
│   └── package.json          # Vite React dev scripts and libraries
│
├── package.json              # Root project orchestrator
└── README.md                 # System Design Documentation
```

---

## 2. Database Schema (MongoDB / Mongoose)

The collections are relational and modeled with queries in mind. The MongoDB schema matches the following Mongoose definitions:

### `users` collection
| Field | Type | Description |
| :--- | :--- | :--- |
| `_id` | String | PK: Unique user identifier (e.g., `john_doe`) |
| `name` | String | User's full name |
| `withdrawableBalance` | Number | Active balance available for user withdrawal (default: `0`) |
| `lastWithdrawalAt` | Date | Timestamp of last manual withdrawal; locks withdrawals if < 24 hours |

### `sales` collection
| Field | Type | Description |
| :--- | :--- | :--- |
| `_id` | ObjectId | PK: Auto-generated MongoDB primary key |
| `userId` | String | FK: References user who made the sale (Indexed) |
| `brand` | String | Brand merchant (e.g., `brand_1`, `brand_2`) |
| `status` | String | `'pending'`, `'approved'`, or `'rejected'` |
| `earning` | Number | Total earnings of the sale |
| `advancePayoutStatus`| String | `'none'` or `'paid'` (Indexed) |
| `advancePaidAmount` | Number | 10% amount paid as advance (default: `0`) |
| `createdAt` | Date | Sale registration date |
| `reconciledAt` | Date | Date reconciled by Admin |

### `payouts` collection
| Field | Type | Description |
| :--- | :--- | :--- |
| `_id` | ObjectId | PK: Auto-generated MongoDB primary key |
| `userId` | String | FK: References user receiving funds (Indexed) |
| `amount` | Number | Total amount of transaction |
| `type` | String | `'advance'` (automated) or `'withdrawal'` (manual) |
| `status` | String | `'pending'`, `'success'`, `'failed'`, or `'cancelled'` |
| `initiatedAt` | Date | Transaction start timestamp (Indexed) |
| `completedAt` | Date | Transaction complete timestamp |
| `failureReason` | String | Bank message if status is `failed` |

### Indexing Decisions
1.  **Index on `sales.userId`**: Optimized for fetching a user's dashboard statistics.
2.  **Index on `sales.status` & `sales.advancePayoutStatus`**: Compound index optimized for the **Advance Payout Job**, which filters pending sales where advance state is `'none'`.
3.  **Index on `payouts.userId` & `payouts.initiatedAt`**: Compound index to quickly fetch sorted transaction history logs for a user.

---

## 3. Class & Domain Service Design

Decoupled ES6 classes handle core rules to separate Express routing from business logic:

### `UserService` (`backend/services/userService.js`)
*   `getUser(userId)`: Retrieves user document.
*   `updateBalance(userId, amount)`: Safely increments or decrements balance (handles negative bounds).
*   `checkWithdrawalEligibility(userId)`: Computes remaining cooldown milliseconds until 24-hour limit ends.
*   `recordWithdrawalTime(userId, date)`: Logs `lastWithdrawalAt` lock timestamp.
*   `resetWithdrawalLock(userId)`: Sets `lastWithdrawalAt = null`, unlocking cooldown limit.

### `SaleService` (`backend/services/saleService.js`)
*   `createSale(data)`: Registers a new affiliate sale under `pending` status.
*   `processAdvancePayouts()`: Executes the system advance payout job.
    *   *Idempotency Check*: Filters sales where `advancePayoutStatus === 'none'`.
    *   Calculates `0.10 * earning` per sale, updates statuses to `paid`, aggregates total payout, updates user balance, and writes a ledger payout transaction.
*   `reconcileSale(saleId, status)`: Approves or rejects a pending sale.
    *   *Approved Sale*: Computes remaining payout `earning - advancePaidAmount` and credits user.
    *   *Rejected Sale*: Deducts advance amount `finalAdjustment = -advancePaidAmount` from user. Supports negative balance adjustments.

### `PayoutService` (`backend/services/payoutService.js`)
*   `initiateWithdrawal(userId, amount)`: Restricts double manual withdrawals inside 24 hours, decrements user balance, locks cooldown time, and registers a `pending` withdrawal payout.
*   `completePayout(payoutId)`: Marks a pending withdrawal transaction as `success`.
*   `failPayout(payoutId, reason)`: Implements **Failed Payout Recovery**:
    *   Restores the withdrawal amount back into the user's `withdrawableBalance`.
    *   Resets the user's `lastWithdrawalAt` lock to `null`, allowing an immediate retry.

---

## 4. API Endpoints

All endpoints are hosted under `/api`:

| Method | Endpoint | Description | Payload (JSON) |
| :--- | :--- | :--- | :--- |
| **GET** | `/api/dashboard` | Fetch user balances, sales, payouts, and overall system lists | Query Params: `userId` |
| **POST** | `/api/sales` | Create a new pending sale (Admin action) | `{ "userId": "john_doe", "brand": "brand_1", "earning": 40 }` |
| **POST** | `/api/jobs/advance-payout` | Trigger the 10% Advance Payout background job | *None* |
| **POST** | `/api/sales/reconcile` | Reconcile a pending sale (Admin action) | `{ "saleId": "sale_123", "status": "approved" \| "rejected" }` |
| **POST** | `/api/withdraw` | User-initiated withdrawal (User action) | `{ "userId": "john_doe", "amount": 25 }` |
| **POST** | `/api/payouts/update-status` | Simulates payout success or bank rejection | `{ "payoutId": "payout_123", "status": "failed" }` |
| **POST** | `/api/db/reset` | Resets MongoDB/mock JSON data back to seeded setup | *None* |

---

## 5. Local Setup & Execution

### Prerequisites
*   Node.js (v18+)
*   MongoDB (Optional - if not running, the application fallback to a local JSON file `backend/db.json` automatically).

### Installation
Run the following in the root project folder:
```bash
# Installs concurrently orchestrator in root and setup all packages in frontend & backend folders
npm run install:all
```

### Running the App Locally
Run the following in the root folder to start both Express (port 5000) and React dev server (port 5173) concurrently:
```bash
npm run dev
```
Open **[http://localhost:5173](http://localhost:5173)** in your browser.

### Running Backend Unit Tests
Execute the backend service test suite (runs 31 assertions covering LLD logic and failsafes):
```bash
npm run test:backend
```

---

## 6. How to Deploy to Vercel

Since the folders are separate, deploying this project on Vercel is highly straightforward and clean:

### A. Deploy Frontend
1.  Import your GitHub repository into Vercel.
2.  Choose the **`frontend`** directory as the Root Directory.
3.  Vercel will auto-detect **Vite** as the framework preset.
4.  Configure the Environment Variable `VITE_API_URL` (or configure a standard rewrite in `vercel.json` if proxying is desired, but since they are hosted separately, you can just set up a custom rewrite or request directly to the backend URL).
    *   *Tip*: To route requests to the backend without CORS config, add a `vercel.json` file in the `frontend` folder redirecting `/api/*` requests to your deployed backend URL.

### B. Deploy Backend
1.  Import the same repository as a new Vercel project.
2.  Choose the **`backend`** directory as the Root Directory.
3.  Vercel will auto-detect the configuration and treat `api/index.js` as the serverless router because of our `backend/vercel.json` definition.
4.  Configure Environment Variables:
    *   `MONGODB_URI`: Connects to MongoDB Atlas (e.g., `mongodb+srv://...`). If left blank, Vercel falls back to in-memory JSON state.
5.  Deploy.

---

## 7. Edge Cases Handled

1.  **Idempotency (Double Advance Payouts)**: The cron job updates sales to `paid` during calculation. Running the job multiple times filters out already-processed sales, avoiding double payouts.
2.  **Negative Balances**: If a user withdraws their advance payout and the sale is later rejected, the system subtracts the advance from their balance (e.g., ₹-5). Future earnings offset this negative balance.
3.  **Withdrawal Lock Reset on Failure**: Standard lockouts block users for 24 hours. If a payout fails, the recovery system clears `lastWithdrawalAt` to `null` so the user can immediately try again.
