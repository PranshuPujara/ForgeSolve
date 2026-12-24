# ForgeSolve

[![CI](https://github.com/PranshuPujara/SolveForge/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/PranshuPujara/SolveForge/actions/workflows/ci.yml)
[![License: Apache-2.0](https://img.shields.io/badge/license-Apache--2.0-informational)](./LICENSE)
[![Node.js 20.19+](https://img.shields.io/badge/Node.js-20.19%2B-informational)](#run-locally)

**Find your next problem. Build a practice habit.**

Practice problems from **Codeforces, LeetCode, and GeeksforGeeks** in one place. Choose your challenge, start solving, and watch Tetsuji work at the forge alongside you.

[Try ForgeSolve](https://forgesolve.vercel.app) · [Local setup](#run-locally) · [API reference](./docs/API.md) · [Contributing](./CONTRIBUTING.md)

## Pick Your Practice

- **Discover:** Choose a platform, difficulty, and topics. Use quick recipes for a head start.
- **Find a problem:** Enter an ID or search LeetCode and GFG titles, even with a typo.
- **Train for interviews:** Filter GFG problems by company or try a timed **Gauntlet**.
- **Practice with friends:** Find Codeforces problems friends have solved or are stuck on.
- **Track your progress:** Connect your profiles, revisit history, and earn blades for your Armory.
- **Try the daily:** Find the LeetCode and GFG daily challenges when available.

### Find a specific problem

| Platform | What to enter | Example |
|---|---|---|
| Codeforces | Contest ID and problem letter | `1900A` |
| LeetCode | Question number, slug, or title | `1` or `two-sum` |
| GFG | Slug, title, or available numeric ID | `longest-common-substring1452` |

Choose a platform, use **Find a specific problem**, then select a match or press **Find**. Select **Solve this** to open it on the original platform and start your session.

<details>
<summary>Good to know about profiles and search</summary>

LeetCode solved filtering uses recent accepted submissions. GFG filtering uses publicly visible solve data. Neither necessarily represents your complete history. The header streak counts days you picked or loaded a problem, not verified solves.

LeetCode and GFG suggestions use a locally cached catalog. If only a limited fallback is available, the UI warns that some problems may be missing. The daily card also identifies GFG fallback picks.

</details>

## Run Locally

**Requirements:** Node.js 20.19 or newer and npm. Docker is optional for a local LeetCode API proxy.

### 1. Clone

```bash
git clone https://github.com/PranshuPujara/SolveForge.git
cd SolveForge
```

### 2. Start the backend

```bash
cd backend
cp .env.example .env
npm ci
npm run dev
```

The backend runs at `http://localhost:5001`. GFG uses the hosted API configured in [backend/.env.example](./backend/.env.example).

### 3. Start the frontend

In a second terminal, from the repository root:

```bash
cd frontend
npm ci
VITE_API_URL=http://localhost:5001 npm run dev
```

Open `http://localhost:5173`. The command points the frontend at your local backend. If you use [frontend/.env.example](./frontend/.env.example) instead, change its deployed URL to your local backend URL.

<details>
<summary>Optional: local LeetCode proxy and data storage</summary>

To run the configured LeetCode proxy locally:

```bash
docker run -d -p 3001:3000 alfaarghya/alfa-leetcode-api:2.0.4
```

Problem discovery can fall back to direct GraphQL or a bundled snapshot without it. Some live features, including LeetCode submission verification, still need the configured proxy. GFG can fall back to a small bundled catalog when its upstream is unavailable.

Handles, filters, history, forge sessions, and Armory items are stored in your browser's `localStorage`; they do not transfer between browsers or devices. Backend snapshots survive restarts only when the host provides persistent storage.

</details>

## Tests

Run from the repository root:

```bash
(cd backend && npm test)                              # backend tests
(cd backend && npm run test:all)                      # all backend tests
(cd frontend && node src/components/forge/forge.test.mjs)
(cd frontend && npm run build)
```

Some backend integration tests start local mock HTTP servers and need permission to bind to localhost.

## Technology

The frontend uses **React**, **Vite**, **Three.js**, and **Lucide**. The backend uses **Node.js** and **Express**, with data from the Codeforces API, an Alfa LeetCode API proxy or direct GraphQL fallback, and a GFG API. There is no application database or account system; user preferences stay in the browser.

## Documentation

- [API reference](./docs/API.md): endpoints, request shapes, and errors.
- [Architecture](./docs/ARCHITECTURE.md): data flow, caching, and search-catalog design.
- [Contributing](./CONTRIBUTING.md): development and contribution guidelines.
- [Security policy](./SECURITY.md) and [Code of conduct](./CODE_OF_CONDUCT.md).
- [Agent guide](./AGENTS.md): repository guidance for coding agents.

## License

Apache-2.0. See [LICENSE](./LICENSE). The ForgeSolve name and logo are not available for reuse without explicit permission.

Built by [Pranshu Pujara](https://github.com/PranshuPujara) · [LinkedIn](https://linkedin.com/in/pranshu-pujara-2a0564376/)
