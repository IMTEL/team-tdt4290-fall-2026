# Deployment

<!-- How the application is deployed to IMTEL test environment: URL, what triggers a deploy, required environment variables and who has access. Agreed with Tobias and Erik. -->

## Status

| Part                  | Where it runs today                                                                                                                                                           |
| --------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Our frontend          | **Not deployed yet.** It runs locally (`npm run dev`, see the [README](../README.md#running-locally))                                                                         |
| RAGdoll and Keycloak  | Deployed by IMTEL at `https://iplvr.it.ntnu.no/backend`, and locally with Docker Compose                                                                                      |
| Our database          | `interviewconfig` on the shared MongoDB server from [`iplvr-infra`](https://github.com/IMTEL/iplvr-infra), on the same server as RAGdoll, and locally with its Docker Compose |
| Shared observer agent | On the deployed RAGdoll (`RAGDOLL_API_URL`)                                                                                                                                   |
| The Candidate         | Unity app built by IMTEL; reads published agents from RAGdoll                                                                                                                 |

The frontend was not deployed at handover (November 2026), so it has no URL, deploy trigger or
access list yet. Ask Tobias and Erik about IMTEL's test environment.

Nothing deploys automatically. CI only checks pull requests and pushes to `main`
([`CONTRIBUTING.md`](../CONTRIBUTING.md#what-ci-checks)).

## What a deployment needs

The app is a standard Next.js server, so any host that runs Node.js 24 works, as long as it can
reach the shared MongoDB server. Templates, job seeker profiles and settings are stored there, in
our own database `interviewconfig`
([decision 0007](decisions/0007-own-database-for-app-data.md)). Without it, saving and listing
them answer 503; agents still work. On the server:

```bash
npm ci
npm run build
npm run start            # serves on port 3000; use -p to choose another (npx next start -p 8080)
```

The build reads no secrets, but `npm run start` needs every variable in
[`.env.example`](../.env.example), set in the host's environment (not in a committed file):

| Variable                                       | Value in a deployment                                                                                                                                                                                                                            |
| ---------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `NEXTAUTH_URL`                                 | The public URL of the app, with `https://`, for example `https://<host>/` (Keycloak sends users back here)                                                                                                                                       |
| `NEXTAUTH_SECRET`                              | A new random value (`openssl rand -base64 32`). Never reuse the local one                                                                                                                                                                        |
| `BACKEND_API_URL`                              | The RAGdoll the counselors' agents are stored in, for example `https://iplvr.it.ntnu.no/backend`                                                                                                                                                 |
| `RAGDOLL_API_URL`                              | The RAGdoll that holds the shared observer agent. Usually the same as above                                                                                                                                                                      |
| `RAGDOLL_OBSERVER_AGENT_ID`, `..._ACCESS_KEY`  | The shared observer agent on that RAGdoll                                                                                                                                                                                                        |
| `KEYCLOAK_ISSUER`                              | The deployed Keycloak's realm URL, `https://<keycloak-host>/realms/ragdoll`                                                                                                                                                                      |
| `KEYCLOAK_CLIENT_ID`, `KEYCLOAK_CLIENT_SECRET` | The deployed realm's client for this app. The secret is not the local `ragdoll-config-secret`                                                                                                                                                    |
| `IDUN_API_KEY`                                 | The project's IDUN key                                                                                                                                                                                                                           |
| `MONGODB_URI`                                  | Our login on the shared MongoDB: `mongodb://interviewconfig_app:<password>@mongodb:27017/interviewconfig?authSource=interviewconfig`. The password is `INTERVIEWCONFIG_DB_PASSWORD` in iplvr-infra's `.env`. URL-encode special characters in it |
| `MONGODB_DATABASE`                             | `interviewconfig` (the default)                                                                                                                                                                                                                  |
| `DATABASE_SYSTEM`                              | Leave unset (`mongodb`). Never `memory` in a deployment: everything saved is lost on restart                                                                                                                                                     |
| `MONGODB_TIMEOUT_MS`                           | Optional. How long to wait for MongoDB before answering 503; 5000 by default                                                                                                                                                                     |

## Checklist before the first deploy

- [ ] **RAGdoll runs our branch.** The deployed RAGdoll must have the changes from `tdt4290/main`
      (publishing, ratings, the temperature fix). On IMTEL's `main` the app starts, but those
      features fail. RAGdoll's saved templates and profiles are no longer needed.
- [ ] **The app reaches our database.** iplvr-infra's stack runs, and its `.env` has an
      `INTERVIEWCONFIG_DB_PASSWORD`, so `scripts/provision.sh` has created `interviewconfig_app`
      (`scripts/check-isolation.sh` checks the login can't read RAGdoll's database). Run in Docker,
      the app joins the `platform` network and uses the host `mongodb:27017`, as in the
      [iplvr-infra README](https://github.com/IMTEL/iplvr-infra#apps-connection-strings). Run
      outside Docker, it needs another way in, since that MongoDB is not published on the server.
- [ ] **Backups.** iplvr-infra's `scripts/backup.sh` backs up every database on the shared MongoDB,
      ours included. Run it before every deploy and keep a copy off the server. Never run
      `docker compose down -v` there.
- [ ] **Keycloak knows the app's URL.** In the deployed realm, the client's **Valid redirect URIs**
      must include `<NEXTAUTH_URL>/api/auth/callback/keycloak`, and **Valid post logout redirect
      URIs** must include `<NEXTAUTH_URL>/login`. `npm run keycloak:setup` only does this for the
      local Keycloak.
- [ ] **HTTPS.** Serve the app over HTTPS only. The app sends HSTS, so once a browser has seen it
      over HTTPS it refuses plain HTTP for two years.
- [ ] **The prompt in RAGdoll matches the repo.** Paste `prompts/observer.nb.md` into the shared
      observer agent on the deployed RAGdoll.
- [ ] **Feedback in The Candidate.** For «Avslutt intervju» to show feedback, set
      `CANDIDATE_OBSERVER_AGENT_ID` in the deployed RAGdoll's environment and `ObserverAgentId` on
      The Candidate's `PublishedRag` asset to the shared observer agent's id (the same agent as
      `RAGDOLL_OBSERVER_AGENT_ID`), and build The Candidate from its `tdt4290/main`.
- [ ] **One instance.** The chat rate limit is kept in the server's memory. With more than one
      instance each counts on its own ([Known gaps](security.md#known-gaps)).
- [ ] **Smoke test.** Run the [manual end-to-end check](testing.md#manual-end-to-end-check)
      against the deployed URL.
