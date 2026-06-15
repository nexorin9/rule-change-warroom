# Rule Change Multi-Department Drill Sandbox

## Product Positioning

Designed for the Medical Affairs Department, Medical Insurance Office, Pharmacy Department, and IT Department, featuring a multi-role drill engine + rule executor + countersign state machine. Each department pre-reviews the impact of rule changes in a simulated environment and outputs drill reports and countersign records.

## Target Roles

- **Medical Affairs Director**: Drill overview, department interception details, report viewing and export
- **Medical Insurance Office Director**: Cost impact dimensions, self-pay item reconciliation, countersign opinion submission
- **Pharmacy Clinical Pharmacist**: Drug rationality interception statistics, countersign opinion submission
- **IT Department Engineer**: Rule package upload, drill initiation, status monitoring, countersign archiving

## Trigger Scenario

When the Medical Insurance Bureau or hospital quality control department issues a new rule package (or a draft rule change for comment), the IT Department imports the rule package into the system. Each department validates the impact scope using desensitized historical data playback in the drill sandbox. After generating a change impact summary, they proceed with countersign confirmation and ultimately export the drill report for archiving.

## Tech Stack

- **Frontend**: React 18 + Vite + TypeScript
- **Backend**: Node.js + Express + TypeScript
- **Storage**: SQLite (local persistence)

## Core Differentiators

- **Rule Executor**: Edge case coverage (empty ruleset, missing fields, circular reference detection)
- **Drill Engine**: Desensitized data replay, supporting department × time × rule three-dimensional cross-section slicing
- **Countersign Workflow State Machine**: Five-state transition (Pending Drill → Drilling → Pending Countersign → Signed → Pending Deployment)

## Quick Demo Path

```bash
# Install dependencies
npm install

# Start backend
npm run server

# Start frontend (another terminal)
npm run dev

# Access http://localhost:5173
```

## Authentication Extension Notes

The API authentication in this system is currently in **stub state**, allowing all requests by default to facilitate development and testing. When deploying to production, extend it as follows:

### API Key Method

Add `X-API-Key: your-api-key` to the request header, and implement real key validation logic in the `validateApiKey()` function in `src/server/middleware/auth.ts` (can connect to a database, Redis, or dedicated key management service).

### JWT Method

Add `Authorization: Bearer <token>` to the request header, and use the `jsonwebtoken` package for real JWT verification in the `validateJwt()` function in `src/server/middleware/auth.ts` (requires key and algorithm configuration).

### Role Permission Reference

| Role | Accessible Paths |
|------|------------------|
| medical_affairs | /api/v1/reports |
| insurance | /api/v1/simulations, /api/v1/signatures |
| pharmacy | /api/v1/rules |
| info_tech | All paths |
| admin | /api/v1/* |

---

## Support the Author

If you find this project helpful, feel free to buy me a coffee! ☕

![Buy Me a Coffee](buymeacoffee.png)

**Buy me a coffee (crypto)**

| Chain | Address |
|-------|---------|
| BTC | `bc1qc0f5tv577z7yt59tw8sqaq3tey98xehy32frzd` |
| ETH / USDT | `0x3b7b6c47491e4778157f0756102f134d05070704` |
| SOL | `6Xuk373zc6x6XWcAAuqvbWW92zabJdCmN3CSwpsVM6sd` |
