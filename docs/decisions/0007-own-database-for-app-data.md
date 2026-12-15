# 0007. Templates, profiles and settings are in our own database; agents stay in RAGdoll

- **Status:** Accepted. Replaces the part of [0004](0004-stateless-backend-for-frontend.md) that
  says RAGdoll stores everything.
- **Date:** 2026-12-12

## Context

Under [0004](0004-stateless-backend-for-frontend.md) everything we keep is in RAGdoll. For agents
that is right: The Candidate reads them from there, and only RAGdoll can chat with them. But we also
stored data that only this app uses: interviewer templates, stillingsmaler, bransjemaler, lovverk,
job seeker profiles and the counselor's settings. To do that, RAGdoll got `/templates`, `/profiles`
and `/user-settings` endpoints that exist only on its `tdt4290/main` branch, not on `main`. So this
app only worked against a forked RAGdoll, and RAGdoll carried a data model (job seeker profiles,
legal frameworks) that has nothing to do with RAGdoll.

Meanwhile the apps on `iplvr.it.ntnu.no` moved to one shared MongoDB server, run from the
`iplvr-infra` repo: one database and one login per app, and a login can only use its own database.
RAGdoll's login can't read ours, and ours can't read RAGdoll's.

## Options

1. **Keep everything in RAGdoll.** Needs `tdt4290/main`'s storage endpoints merged into RAGdoll
   `main`, with nine merge conflicts, and keeps this app's data model inside RAGdoll.
2. **Our own database for what only we use; agents stay in RAGdoll.** Our data lives with our code.
   RAGdoll `main` only lacks publishing and message feedback for this app to work.
3. **Our own database for everything, agents included.** The Candidate reads agents from RAGdoll,
   and only RAGdoll can chat with them, so we would keep two copies in step.

## Decision

Option 2.

- Templates of every kind, job seeker profiles and settings are in our `interviewconfig` database
  on the shared MongoDB, which we log in to as `interviewconfig_app`.
- The DAO pattern, as in RAGdoll: `src/server/dao/` has one interface per record type
  (`TemplateDao`, `ProfileDao`, `UserSettingsDao`), a MongoDB implementation and an in-memory one,
  and `getDaos()` picks one from `DATABASE_SYSTEM`. Routes only use the interfaces.
- Every DAO method takes the owner, the counselor's Keycloak id (`sub`) from the encrypted session
  cookie (`getSessionUserId`), and only reads or changes that owner's records. RAGdoll used to
  check the owner; now the DAO does.
- Agents, their access keys, publishing and message feedback stay in RAGdoll. Feedback has to: RAGdoll
  puts an agent's latest ratings into its prompt.
- The rest of [0004](0004-stateless-backend-for-frontend.md) stands: the browser only talks to our
  routes, and keys never reach it.

## Consequences

- The app needs `MONGODB_URI` (see `.env.example`) and the shared MongoDB running. While the
  database can't be reached, saving and listing templates, profiles and settings answer 503;
  without `MONGODB_URI` they answer 500. Agents still work.
- RAGdoll `main` no longer needs `/templates`, `/profiles` or `/user-settings`. To run this app
  against RAGdoll `main`, only publishing and message feedback must be ported from `tdt4290/main`.
- Templates, profiles and settings already saved in RAGdoll are not moved: our login can't read
  RAGdoll's database, by design. They have to be re-created, or copied once by someone with the
  root login.
- Integration tests run the DAOs and routes against a real `mongod` with login required
  (`mongodb-memory-server`), with the same restricted user as on the server. The e2e tests use the
  in-memory DAOs (`DATABASE_SYSTEM=memory`).
- `/api/templates/[id]` now only changes or deletes interviewer templates. Before, it changed or
  deleted any of the counselor's templates by id, of any kind.
