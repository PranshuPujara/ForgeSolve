# ForgeSolve Architecture & System Design

This document details the architecture, data flow, caching lifecycle, and runtime mechanics of **ForgeSolve**.

---

## 1. High-Level Architecture

ForgeSolve is a two-tier application backed by third-party competitive programming APIs:

```mermaid
graph TB
    subgraph ClientBrowser [Browser Client - React 18 + Vite]
        UI[App.jsx & UI Components]
        Store[(localStorage fs_*)]
        ForgeSession[useForgeSession Hook]
        AxiosClient[api.js Axios Client]
    end

    subgraph BackendAPI [Stateless Express Backend]
        Router[Routers: /problems, /codeforces, /leetcode, /solve, /health]
        FilterEngine[filterEngine.js & friendPick.js]
        Cache[(node-cache in-memory)]
        CFService[codeforcesService.js]
        FriendsService[friendsService.js - Queued 2.1s Gap]
        LCService[leetcodeService.js - SingleFlight]
        GFGService[gfgService.js]
    end

    subgraph ExternalServices [External Data Providers]
        CFAPI[Codeforces Official API]
        AlfaLCAPI[Alfa LeetCode API Container / Upstream]
        LCGraphQL[LeetCode Direct GraphQL Fallback]
        GFGAPI[GFG API]
        GFGStatic[GeeksforGeeks Curated Fallback]
    end

    UI <--> Store
    UI --> AxiosClient
    ForgeSession -->|Polls every 15s| AxiosClient
    AxiosClient -->|HTTP / REST| Router

    Router --> FilterEngine
    Router --> Cache
    Router --> CFService
    Router --> FriendsService
    Router --> LCService
    Router --> GFGService

    CFService -->|HTTP Axios 10s timeout| CFAPI
    FriendsService -->|Polite serialized queue| CFAPI
    LCService -->|Paginated limit=100| AlfaLCAPI
    LCService -.->|Automatic Failover| LCGraphQL
    GFGService --> GFGAPI
    GFGService -.->|Fallback| GFGStatic
```

---

## 2. Core Design Principles

### Stateless Backend
- **No Database**: The backend does not maintain a database (PostgreSQL, MongoDB, Redis, etc.).
- **Zero Server Sessions**: All user personalization state is transmitted by the client in request payloads or stored in client-side storage.
- **Reverse Proxy Compatibility**: Configured with `app.set('trust proxy', 1)` to correctly inspect client IPs behind Render and Vercel reverse proxies.
- **RFC-Compliant Rate Limiting**: Global ceiling of **120 requests/minute per client IP** using `express-rate-limit` draft-7 headers, preventing denial of service without blocking legitimate browsing.

### SingleFlight Request Deduplication
- Simultaneous concurrent requests for identical data are coalesced into a single in-flight promise:
  - **LeetCode Problem Set**: `inFlightFetchPromise` deduplicates background pagination sweeps.
  - **User Solved Slugs**: `inFlightUserSolved` Map prevents duplicate calls when React mounts or profile screens load.
  - **User Stats**: `inFlightUserStats` Map deduplicates parallel analytics calls.

### Resilient Degradation & Fallbacks
- **Polite Codeforces Queue**: `friendsService.js` enqueues requests with a 2,100ms delay (`CF_REQUEST_GAP_MS`) to respect Codeforces' rate limit (≤ 1 req/2s).
- **Graceful LeetCode Fallback**:
  1. Primary: Paginated fetch from Alfa LeetCode API (`limit=100` up to 6,000 problems).
  2. Secondary: Direct LeetCode GraphQL query for problem list.
  3. Tertiary: Last-good or bundled offline snapshot, with a default 300s fallback TTL.
  4. Quaternary: A smaller curated static set if no usable snapshot is available.
- **Non-Destructive Friend Relaxation**: When friend filters yield 0 matches, the query automatically loosens secondary criteria (history, rating bands, tags) without dropping the friend filter.

---

## 3. Data Flow & Filter Pipeline

The central problem discovery endpoint is `POST /api/problems/pick`.

```mermaid
sequenceDiagram
    autonumber
    actor User
    participant Frontend as Frontend (App.jsx)
    participant Backend as Backend (/api/problems/pick)
    participant FriendsSvc as friendsService.js
    participant Engine as filterEngine.js & friendPick.js
    participant Cache as node-cache

    User->>Frontend: Clicks "Get Problem" (or presses Enter)
    Frontend->>Frontend: Gathers filters, history, and user solves from localStorage
    Frontend->>Backend: POST /api/problems/pick (payload)

    alt LeetCode / CF Problem Pool not cached
        Backend->>Cache: Fetch & cache full problemset (TTL: 1h)
    else Cached
        Backend->>Cache: Retrieve cached problem pool (O(1))
    end

    opt Friend Mode Active (catchup / solved / stuck)
        Backend->>FriendsSvc: getFriendsStatus(handles)
        FriendsSvc->>FriendsSvc: Check 10-min cache or queue CF user.status
        FriendsSvc-->>Backend: friends [{handle, solved, attempted}]
        Backend->>Engine: buildIndex(friends)
    end

    Backend->>Engine: filterProblems (Tags -> Difficulty/Rating -> User Solves -> History)
    Backend->>Engine: applyMode (catchup / solved / stuck)

    alt 0 matches under Friend Mode
        Backend->>Engine: Run relaxation ladder (history -> rating ±200 -> rating ±400 -> drop tags)
    end

    alt Matched problems > 0
        Backend->>Engine: weightedPick(matches, count^1)
        Backend-->>Frontend: 200 OK { problem, meta: { friend: { relaxed, message } } }
    else Still 0 matches
        Backend-->>Frontend: 404 Not Found { noFriendMatch: true }
    end

    Frontend->>Frontend: Update history, active forge session, and UI
    Frontend-->>User: Render ProblemCard & FriendMatchNote
```

### Filter Evaluation Sequence
1. **Tags**: OR-logic matching across problem tag arrays (case-insensitive).
2. **Difficulty / Rating**: Codeforces rating range (`[minRating, maxRating]`) OR platform difficulty label (`easy`, `medium`, `hard`).
3. **LeetCode Solved Sets**: Filter by `excludeUserSolvedSlugs` or `showOnlyUserSolvedSlugs` (show-only takes precedence if both present).
4. **History**: Exclude problem IDs present in `history`.
5. **Codeforces Solved Sets**: Filter by `excludeUserSolved` or `showOnlyUserSolved`.
6. **Friend Filtering**: Applied post-filter via `friendPick.js`:
   - `catchup`: Requires `solvedBy.has(id)` AND `!mine.has(id)`.
   - `solved`: Requires `solvedBy.has(id)`.
   - `stuck`: Requires `stuckBy.has(id)` (attempted without AC).
7. **Weighted Selection**: Probability proportional to number of friends who solved/attempted the problem.

---

## 4. Live Submission Tracking & Forge Session

Live submission tracking is managed collaboratively between the client and backend:
1. When a problem is picked and the user begins practice, `useForgeSession` is initialized with `{ problem, handle, platform }`.
2. The client polls `GET /api/solve/check` every 15 seconds (first poll after 8 seconds).
3. The backend inspects recent submissions:
   - **Codeforces**: Queries `user.status` (count 30) to identify accepted solutions and count failed attempts since session start.
   - **LeetCode**: Queries `acSubmission` (limit 20) via Alfa API to detect recent AC timestamp.
   - **GFG**: Checks the configured GFG API's public solve data, subject to availability and completeness.
4. **Grading & Armory**:
   - Time elapsed + failed attempt count determine the blade grade: **Rough**, **Tempered**, **Fine**, or **Masterwork**.
   - Upon acceptance, the completed blade is added to the user's permanent Armory in `localStorage` (`fs_armory`).

---

## 5. Caching Strategy & TTLs

| Cache Key | Content | TTL | Storage |
|---|---|---|---|
| `cf_problemset` | Complete Codeforces problem catalog (~9,000+ problems) | 1 hour (`CACHE_TTL_SECONDS`) | Backend In-Memory |
| `leetcode_problemset` | Complete free LeetCode problem catalog (~3,320 problems) | 1 hour (`LEETCODE_CACHE_TTL_SECONDS`) | Backend In-Memory |
| `friends_status_<handle>` | Per-friend Codeforces solved & attempted ID sets | 10 minutes (`FRIENDS_CACHE_TTL_SECONDS`) | Backend In-Memory |
| `lc:user:<username>` | LeetCode user solved problem slugs | 10 minutes (`LEETCODE_USER_CACHE_TTL_SECONDS`) | Backend In-Memory |
| `lc:stats:<username>` | LeetCode user profile analytics & tag distribution | 10 minutes (`LEETCODE_USER_CACHE_TTL_SECONDS`) | Backend In-Memory |
| `fs_history` | History of picked problem IDs | Persistent (max 200 items) | Client LocalStorage |
| `fs_armory` | Forged weapon collection and grades | Persistent (max 60 items) | Client LocalStorage |
| `fs_forge_session` | Active practice problem, start timestamp, and state | Persistent across page reloads | Client LocalStorage |

> **Immutability Contract**: All backend cache entries use `useClones: false`. Objects returned from `cache.get()` must **never be mutated directly**. Always create copies (`[...problems]`) before sorting or filtering.

---

## 6. Problem Search Catalog

LeetCode and GFG suggestions and exact lookup use `backend/services/searchCatalog.js`. The frontend debounces title searches and calls `GET /api/problems/suggest`; exact ID and slug requests use `POST /api/problems/reattempt`. Codeforces exact lookup uses its existing problem pool and does not use title suggestions.

On the first search for a platform, the search catalog loads a local seed and builds an in-memory index of normalized titles, slugs, and available numeric IDs. It starts an upstream refresh in the background so the seed can serve searches without waiting for the live request. The same catalog supplies suggestions and exact lookups. A previous catalog remains available to exact lookup for five minutes after replacement, allowing a recently displayed suggestion to resolve during a refresh.

- **LeetCode seed:** The service's last-good snapshot, bundled snapshot, or smaller curated fallback. Its existing live service refreshes the search catalog when available.
- **GFG seed:** A valid persisted last-good search catalog, or the smaller bundled static set when no snapshot is available. A complete live catalog can be saved to `backend/data/gfg-search.last-good.json`.
- **Refresh:** One in-flight refresh per platform. Successful complete data is refreshed hourly; failures and incomplete data are retried after two minutes. A partial or non-authoritative response cannot replace an existing complete catalog.
- **Incomplete data:** Suggestions include `partial` and `refreshing` flags. If an exact lookup cannot be resolved against an incomplete catalog, it returns `503` rather than a definitive `404`.
- **Persistence:** Runtime last-good files are gitignored. File writes may fail on a read-only filesystem, and ephemeral hosting may discard them on restart. The in-memory catalog remains usable for the lifetime of the process.

The index is process-local, not a shared database. Multiple server instances refresh independently, and the catalog can lag behind upstream changes. Search results are capped and typo matching is approximate, so a missing suggestion is not proof that a problem does not exist.
