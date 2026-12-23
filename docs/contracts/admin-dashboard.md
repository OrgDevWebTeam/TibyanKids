# Admin dashboard contract (v1.0)

- Owners: Mousa (the API), Osama (the screen), Ola (the design: "Platform admin", section 2).
- Status: proposed on 2026-12-15, for Qussai to agree.
- Code: `apps/api/src/controllers/adminDashboardController.js`.

### Platform navigation

`GET /api/v1/admin/shell` requires a Platform Admin session. Returns only
`{ status: "success", unread, openReports, newReports, openFlags }` (numbers) with caching disabled.
Unread notifications belong to the caller. `openReports` counts every report without a
decision. `newReports` counts only the new ones the Platform Admin handles, never about content ([admin-reports.md](admin-reports.md)). The sidebar shows `newReports`. `openFlags` counts open support flags only.

### Dashboard overview

The console uses `GET /api/v1/admin/dashboard?view=overview&days=7` with the same
authorization, period validation and high-risk classification as the default view.
`reports` counts every report, as `openReports` of the shell does. Open is a snapshot. New submissions
in the rolling period are compared to the immediately preceding equal period, including
reports subsequently closed. Intervals include their start and exclude their end (`asOf`).
High-risk comparison windows are always 24 hours. Timestamps render in `timeZone`, the
configured platform default. No percentage is available for a zero baseline.

The sidebar keeps its nine items. The console has no reviewer assignment or Quran plan page: the
content admin sets the Quran plan on the Add content page.

The overview omits `people`. `activeUsers` is
`{ total, roles: [{ role, total }] }`: the people who used the platform in the period, for `child`, `parent`,
`teacher`, `content_admin`, `reviewer` and `platform_admin`. An account counts when its `lastActiveAt`
is in the period and it is active and verified. A child has no account and counts when they did a
learning activity (a reward, evidence, or a Quran or Arabic attempt). Only totals are sent.
`supportFlags` counts open flags only, excluding cases in progress.
`recentAudit` contains up to four events with action, result and at only. Unknown actions
return null. High-risk rows add only the Platform Admin actor's display name when available.
No target, IDs, notes or metadata are sent. The header checks `GET /api/v1/health` for API
availability only.

### Dashboard

`GET /api/v1/admin/dashboard?days=7`, platform admins only. `days` is the page's "Period": `7` (the
default), `30` or `90`. Anything else is a 400.

```json
{
  "days": 7,
  "needAttention": { "total": 17, "pending": 12, "suspended": 5 },
  "reports": { "open": 4, "new": 3, "newBefore": 3 },
  "highRisk": {
    "last24Hours": 6,
    "dayBefore": 4,
    "recent": [
      {
        "id": "665f1c2ab7e4d20012a3b4c5",
        "action": "role.changed",
        "result": "success",
        "by": "Huda",
        "account": { "id": "665f1c2ab7e4d20012a3b4c6", "name": "Omar" },
        "fromRole": "teacher",
        "toRole": "content_admin",
        "reason": null,
        "at": "2026-12-15T09:00:00.000Z"
      }
    ]
  },
  "people": [{ "role": "child", "total": 40, "new": 6 }]
}
```

| On the screen            | Field                                                                                     |
| ------------------------ | ----------------------------------------------------------------------------------------- |
| Need attention           | `needAttention`: accounts whose email is not verified (`pending`) and suspended ones, now |
| Pending reports          | `reports.open`, now. `new` and `newBefore`: made in the period, and in the one before     |
| High-risk, 24h           | `highRisk.last24Hours`, and the 24 hours before in `dayBefore`                            |
| Recent high-risk actions | `highRisk.recent`: the latest 5, from any date                                            |
| Users by role            | `people`: always 6 rows, in the design's order. `new`: made in the period                 |
| Recent audit events      | `GET /admin/audit-events?limit=4`, which exists                                           |
| How the AI is doing      | `GET /admin/ai-stats` (`ai-stats.md`), which exists                                       |

- `people` counts accounts that can sign in, and children with consent.
- High-risk actions: `role.changed`, `user.created`, `user.suspended`, `user.deactivated`,
  `user.reactivated`, `user.data_exported`,
  `audit.exported`, `recovery.completed`, `settings.updated`,
  `subscription.plan_changed`, `subscription.cancelled`, `plans.updated` and `payments.updated`.
- `by` and `account.name` are `null` when the account was deleted. `account` is `null` for an export.
- The percentages on the cards are for the screen to work out. With 0 before, show no percentage.

## Not here, and in the design

1. **"Active users".** `people` counts accounts. `User.lastActiveAt` now keeps the last use of each account
   ([admin-users.md](admin-users.md)), but no history, and the dashboard does not use it yet.
2. **A trend for "Need attention".** Yesterday's number is not saved.
3. **Opening a child's data** in the high-risk list. It is written for every recording that is played,
   so it would hide the rest. It is in the audit log.
