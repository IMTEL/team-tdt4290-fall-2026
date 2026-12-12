# Handover

For **IMTEL**, or whoever takes over the app after the course (TDT4290, autumn 2026). This document gathers what you need to own and run the app in one place: where everything is, which secrets exist and how to change them, what has to stay in step between the repos, and what to do first. The details are in the other docs; this page links to them.

The app was handed over to IMTEL when the course ended, on 20 November 2026. The team is listed
in the [README](../README.md#team); after the course, reach us through the project's Slack channel
with IMTEL.

## Contents

- [What you are taking over](#what-you-are-taking-over)
- [Who to ask](#who-to-ask)
- [Secrets](#secrets)
- [Things that must be changed together](#things-that-must-be-changed-together)
- [Keeping it healthy](#keeping-it-healthy)
- [What to do first](#what-to-do-first)
- [Where to read more](#where-to-read-more)

## What you are taking over

| Part                         | Where                                                                                                                                        | State at handover                                                                                                                               |
| ---------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------- |
| This app (frontend and BFF)  | `IMTEL/team-tdt4290-fall-2026`, branch `main`                                                                                                | Works locally; not deployed ([`deployment.md`](deployment.md))                                                                                  |
| Our changes to RAGdoll       | `IMTEL/RAGdoll`, branch `tdt4290/main`                                                                                                       | Needed by the app; not merged into IMTEL's `main` ([future plans](future-plans.md#merge-our-ragdoll-and-the-candidate-branches))                |
| Our changes to The Candidate | `IMTEL/The-Candidate`, branch `tdt4290/main` (#38, #39)                                                                                      | Lists only published agents, and shows the observer's feedback when the interview ends; not merged into IMTEL's `main`                          |
| Our database                 | `interviewconfig` on the shared MongoDB server from [`IMTEL/iplvr-infra`](https://github.com/IMTEL/iplvr-infra), login `interviewconfig_app` | Holds templates, job seeker profiles and settings ([decision 0007](decisions/0007-own-database-for-app-data.md)). Runs locally and in the tests |
| Shared observer agent        | An agent on the RAGdoll at `RAGDOLL_API_URL`; its prompt in [`prompts/`](../prompts/)                                                        | Running on the deployed RAGdoll                                                                                                                 |
| CI                           | GitHub Actions: `.github/workflows/ci.yml` and `playwright.yml`                                                                              | Runs on every pull request and push to `main`. Nothing deploys automatically                                                                    |

Counselors' work is in two places. Agents, their ratings and whether they are published are in
RAGdoll. Templates of every kind, job seeker profiles and settings (Min profil included) are in our
own database, `interviewconfig`, on the shared MongoDB server run from `iplvr-infra`
([decision 0007](decisions/0007-own-database-for-app-data.md)). iplvr-infra's
`scripts/backup.sh` backs up every database on that server, ours included; RAGdoll's data is backed
up as RAGdoll's docs say. Drafts are the exception: they only live in each counselor's browser.

Templates, profiles and settings saved in RAGdoll before decision 0007 were not moved: our login
can't read RAGdoll's database, by design. Someone with iplvr-infra's root login can copy them once,
if they are wanted.

## Who to ask

| About                                   | Ask                                                                                    |
| --------------------------------------- | -------------------------------------------------------------------------------------- |
| The Candidate and how it shows agents   | Mathias (IMTEL)                                                                        |
| Deployment and IMTEL's test environment | Tobias and Erik (IMTEL)                                                                |
| What the product should do              | The product owners: Mikhail, Ekaterina, Mathias, Erik and Tobias (IMTEL)               |
| Why the code looks the way it does      | [`decisions/`](decisions/README.md) first, then the team ([README](../README.md#team)) |

## Secrets

All secrets are environment variables on the server running the app, listed with dummy values in
[`.env.example`](../.env.example) and explained in
[Secrets and configuration](architecture.md#secrets-and-configuration). None of them is in the
repo, and none reaches the browser. If one is ever committed or leaked, change it; removing the
commit is not enough.

| Secret                        | Who issues it                                            | How to change it, and what happens                                                                                                                                                                                                                                                          |
| ----------------------------- | -------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `MONGODB_URI`                 | iplvr-infra: `INTERVIEWCONFIG_DB_PASSWORD` in its `.env` | Change the password in iplvr-infra's `.env` and run its `scripts/provision.sh` ([Changing a password](https://github.com/IMTEL/iplvr-infra#changing-a-password)), then put it in `MONGODB_URI` and restart. Templates, profiles and settings answer 503 until both match; agents still work |
| `NEXTAUTH_SECRET`             | You (`openssl rand -base64 32`)                          | Set a new value and restart. Everyone is logged out once                                                                                                                                                                                                                                    |
| `KEYCLOAK_CLIENT_SECRET`      | Keycloak, the app's client in the realm                  | Regenerate it under the client's **Credentials** in Keycloak, then set it and restart. Logging in fails until both match                                                                                                                                                                    |
| `RAGDOLL_OBSERVER_ACCESS_KEY` | RAGdoll, on the shared observer agent                    | Make a new access key for the agent in RAGdoll, then set it and restart. The observer fails until both match                                                                                                                                                                                |
| `IDUN_API_KEY`                | IDUN (NTNU)                                              | Set the new key and restart. **New** agents get it. Agents saved earlier keep the key they were saved with, because RAGdoll stores a copy on each agent and our edits leave it as it is. If the old key is revoked, those agents stop answering until their key is updated in RAGdoll       |
| The Candidate's client key    | RAGdoll                                                  | Not used by this app. It is set in RAGdoll's and The Candidate's environment ([decision 0003](decisions/0003-publish-to-the-candidate.md)). It lets The Candidate chat with published agents and with the observer agent, nothing else                                                      |

**Open question:** we have not found out how to update the IDUN key on agents that are already
saved in RAGdoll (a script or a database update). Ask Mathias or Erik before you revoke an old key.

## Things that must be changed together

- **The app and RAGdoll's `tdt4290/main`.** The app needs RAGdoll's publishing, ratings and the
  temperature fix. On IMTEL's `main` of RAGdoll the app starts, but those features fail. Merge
  them, or deploy RAGdoll from the branch. RAGdoll's `/templates`, `/profiles` and
  `/user-settings` on that branch are no longer used by this app
  ([decision 0007](decisions/0007-own-database-for-app-data.md)).
- **The app and iplvr-infra.** `mongo/provision.js` there creates our database and login, and
  `INTERVIEWCONFIG_DB_PASSWORD` in its `.env` must match the password in our `MONGODB_URI`.
- **The prompt in `prompts/` and the shared observer agent in RAGdoll.** RAGdoll holds a copy.
  After changing `prompts/observer.nb.md`, paste it into the agent in RAGdoll; never change it only there
  ([Prompts](../CONTRIBUTING.md#prompts)).
- **Formats the code reads from the language model**: the observer's `Bra:`, `Bedre:` and
  `For kort:` lines, and its reply to `SAMMENDRAG AV VURDERINGER:`. Change the prompt and the parser
  together.
- **The observer's format is read in two repos.** The Candidate parses the same `Bra:` / `Bedre:` /
  `For kort:` lines and checks the quotes in `Assets/Scripts/Core/ObserverFeedback.cs`, a copy of
  `src/domain/observerFeedback.ts`. A change to `prompts/observer.nb.md` or to one parser needs the
  same change in the other.
- **The observer agent's id in RAGdoll and The Candidate.** The Candidate asks the observer with
  its client key, so RAGdoll's `CANDIDATE_OBSERVER_AGENT_ID` and `ObserverAgentId` on The
  Candidate's `PublishedRag` asset must name the same agent as `RAGDOLL_OBSERVER_AGENT_ID` here.
- **Keycloak's redirect URIs and `NEXTAUTH_URL`.** When the app's address changes, update the
  client's redirect URIs in Keycloak
  ([checklist](deployment.md#checklist-before-the-first-deploy)).
- **The built-in legal texts** (`src/data/legal-templates.ts`) and the law. The wording has not
  been checked by the customer yet, and laws change.

## Keeping it healthy

- **Before every change**: `npm run check`, and `npm run test:e2e` for anything a user sees
  ([`testing.md`](testing.md), [`e2e-testing.md`](e2e-testing.md)). CI runs both on pull requests.
- **Before a demo or a deploy**: the [manual end-to-end check](testing.md#manual-end-to-end-check)
  against the real RAGdoll, Keycloak and IDUN.
- **Dependencies**: run `npm audit` after changing them, and patch known vulnerabilities in their
  own pull request. The app runs on Node.js 24 and Next.js 16; read the Next.js upgrade guide in
  `node_modules/next/dist/docs/` before upgrading, as its APIs change between versions.
- **Accessibility**: the axe tests in `e2e/accessibility.spec.ts` must stay green. New pages are
  checked by adding them there.
- **Known weaknesses** are listed in [Known gaps](security.md#known-gaps) in `security.md`.
  Read them before deploying more widely.

## What to do first

1. **Merge our RAGdoll and The Candidate branches** into IMTEL's `main`.
2. **Deploy the app** following [`deployment.md`](deployment.md), and write down there the URL,
   what triggers a deploy and who has access.
3. **Have the legal texts checked** by the customer or a legal expert, and replace the EU
   placeholders ([future plans](future-plans.md#replace-the-eu-placeholders-with-real-eu-laws)).
4. **Then the rest of [`future-plans.md`](future-plans.md)**, such as new agent types
   ([`extending.md`](extending.md#add-a-new-agent-type)).

## Where to read more

| To                                  | Read                                                                                                                            |
| ----------------------------------- | ------------------------------------------------------------------------------------------------------------------------------- |
| Run it on your machine              | [README: Running locally](../README.md#running-locally)                                                                         |
| Understand how it fits together     | [`architecture.md`](architecture.md), with [names in the app and in the code](architecture.md#names-in-the-app-and-in-the-code) |
| Add a new agent type or feature     | [`extending.md`](extending.md)                                                                                                  |
| Work in the repo                    | [`CONTRIBUTING.md`](../CONTRIBUTING.md)                                                                                         |
| Know what the counselors see        | [`user-guide.md`](user-guide.md)                                                                                                |
| Test publishing all the way into VR | [`testing-publish-to-the-candidate.md`](testing-publish-to-the-candidate.md)                                                    |
