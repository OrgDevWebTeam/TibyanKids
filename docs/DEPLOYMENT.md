# Deployment

## How it works

| Event                    | What happens                                                                                                                                                                              |
| ------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Pull request             | `Container build` builds the image, starts it, checks `/api/v1/health`, checks protected routes return 401, and checks production refuses an invalid configuration. Nothing is published. |
| Merge to `main`          | The image is built and pushed to GitHub Container Registry as `ghcr.io/<owner>/tibyan-api:<commit sha>`, then the staging job runs.                                                       |
| Manual run, `production` | Run **Deploy** from the Actions tab, choose `production` and a commit SHA. A required reviewer must approve before the job runs.                                                          |
| Rollback                 | Run **Deploy** again with an older commit SHA. The image already exists, so nothing is rebuilt.                                                                                           |

Pull requests never deploy and never see secrets, so forks of this public repo cannot reach them.

## Current state

The pipeline publishes images but has **no deploy target yet**, because the host is not chosen. The
deploy steps report this clearly instead of pretending to deploy.

When a host is chosen:

1. Add the deploy commands to the `Deploy` steps in `.github/workflows/deploy.yml`.
2. Set a repository variable `DEPLOY_TARGET` (for example `fly`, `render`, `aws`).
3. Add that host's credentials as **environment secrets** in each GitHub Environment
   (`staging`, `production`), never as repository secrets, so staging cannot see production's.
4. Set each environment's variables (see `apps/api/.env.example`): `NODE_ENV`, `PORT`, `DATABASE`
   (with the `<PASSWORD>` placeholder), `DATABASE_PASSWORD`, `JWT_SECRET` (at least 32 characters),
   `CLIENT_ORIGIN`, `RESEND_API_KEY` and `MAIL_FROM`. The API refuses to start if any of them is
   missing or invalid.
5. There are no migrations to run. The API uses mongoose, which creates collections and indexes
   from the models when it connects.
6. Email goes through Resend (CRS 9.1, OPS-009, BE-20). Add `RESEND_API_KEY` as an environment
   secret, one key for each environment, and set `MAIL_FROM` to an address on the verified domain.
   Without email, no parent can verify their address, so no parent can create a child (FR-AUTH-001).
7. Payments go through PayPal (`docs/contracts/subscription.md`) and are off until `PAYPAL_MODE` is set:
   `sandbox` on staging, `live` on production. Both need `PAYPAL_CLIENT_ID`, `PAYPAL_CLIENT_SECRET`
   and `PAYPAL_WEBHOOK_ID`, from a webhook on `<API>/api/v1/webhooks/paypal`. The business account must
   have "Save payment methods". `PAYPAL_CARDS=on` adds cards, once PayPal has approved the account for
   "Advanced Credit and Debit Card Payments".
   These variables are optional: a platform admin can enter the account in Settings instead
   (`docs/contracts/admin-payments.md`), and what is saved there replaces them.

## Staging from a USB drive

Staging can run on our own Ubuntu 24.04 server without the pipeline. `node infra/staging/pack.mjs` packs the API
and Caddy images, the website, the sounds and the services' source into `staging-bundle/`, with checksums and no
secret. On the server `setup.sh` makes the keys and starts it, `create-first-admin.js` makes the first platform
admin, and `setup-ai.sh` builds the real models there. The steps: `infra/staging/README.md`.

## Environments

| Environment | Database                                                               | Deploys                      |
| ----------- | ---------------------------------------------------------------------- | ---------------------------- |
| staging     | Its own MongoDB project and user, synthetic data only                  | Automatic on merge to `main` |
| production  | Its own MongoDB project and user, the only place with real family data | Manual, approved             |

## Free-budget notes (MongoDB Atlas)

- The free tier allows **one free cluster per Atlas project**, so staging and production each need
  their own project.
- It is shared hardware with no uptime SLA, and **Atlas automated backups are not available on it**
  (use `mongodump` / `mongorestore` instead). That is acceptable for staging with synthetic data.
- **Do not put real children's data on it.** Before production holds real data, move to a paid tier
  with backups, and run the backup restore test (a release gate).
