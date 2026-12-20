# QuickOps Queue

Ops Queue is a small request triage and assignment app. A coordinator can add requests, filter the queue, and run a deterministic assignment across three agents with limited capacity.

## Setup

Requires Node.js 22 or later (Node 22+ includes `node:sqlite`).

```bash
npm install
```

## Run

```bash
npm run dev
```

Open [http://localhost:3000](http://localhost:3000).

The first API request creates `data/quickops.db` from `seed.json`. Later requests and assignments survive a server restart because they are stored in that SQLite file.

```bash
npm test
npm run build
npm start
```

## API

| Method | Path | Purpose |
| --- | --- | --- |
| `GET` | `/api/agents` | Agents, skills, capacity, remaining capacity, assigned request IDs |
| `GET` | `/api/requests` | Requests with assignment or unassigned reason |
| `POST` | `/api/requests` | Create a request |
| `POST` | `/api/assignments` | Run assignment and persist the result |

### Create request body

```json
{
  "title": "Investigate checkout 500s",
  "priority": 1,
  "skill": "api",
  "effortPoints": 3
}
```

Validation:

- `title`: 3–120 characters after trim
- `priority`: `1`, `2`, or `3`
- `skill`: `api`, `ui`, `data`, or `security`
- `effortPoints`: integer `1`–`5`

The server generates `id` and `createdAt`. Invalid JSON or invalid fields return `400` with an `error` message and a `fields` map. A successful create returns `201`.

### Assignment response

```json
{
  "assignedCount": 6,
  "unassignedIds": ["R105", "R106", "R108"],
  "unassigned": [
    { "id": "R105", "reason": "no_matching_skill" }
  ]
}
```

`assignedCount` is the number of requests assigned by that run. Existing assignments are never moved. Running assignment twice with no new requests leaves the store unchanged and returns `assignedCount: 0`.

## Screenshot

![Ops Queue after the first assignment run](docs/queue.png)

## Design Notes

**Data model.** SQLite tables for `agents` and `requests`. Agent skills are stored as JSON. A request keeps either `assigned_agent_id` or `unassigned_reason` (`no_matching_skill` or `no_capacity`). Remaining capacity is derived: agent capacity minus effort of currently assigned requests. Seed data is loaded once, then the database is the source of truth.

**Algorithm.** Only unassigned requests are considered. They are sorted by priority ascending (1 highest), then `createdAt`, then id. For each request, agents without the skill are ignored. If nobody has the skill, the reason is `no_matching_skill`. If the skill exists but nobody has enough remaining capacity, the reason is `no_capacity`. Otherwise the eligible agent with the most capacity left after taking the request is chosen; equal remaining capacity breaks toward the lowest agent id. Assigned effort consumes capacity for later requests in the same run. Already assigned requests are skipped, so a second run is a no-op.

**Assumptions.** Unassigned reasons are refreshed on each run for requests that are still unassigned. New requests stay unassigned until assignment is run. IDs for created requests continue the `R###` sequence. Title comparison uses trimmed length. The coordinator is a single trusted user, so there is no auth.

**Improvement with more time.** Persist assignment runs as an audit log (who was considered, remaining capacity at each step, why a request was skipped) so a coordinator can inspect a decision without re-deriving it from the current queue.

## Tests

`src/lib/assignment.test.ts` covers skill mismatch, insufficient capacity, remaining-capacity choice, id tie-break, seed outcomes, and an idempotent second run. `src/lib/validation.test.ts` covers malformed bodies and field rules.

## Time spent

About 4 hours.

## Incomplete items

None of the required behavior is unfinished. A live deployment was not added because the brief marks it optional.
