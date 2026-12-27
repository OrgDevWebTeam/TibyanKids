const DAY_MS = 24 * 60 * 60 * 1000;

// When a recording made at `recordedAt` must be deleted (SEC-006)
export function audioExpiryFor(recordedAt, retentionDays) {
  return new Date(recordedAt.getTime() + retentionDays * DAY_MS);
}
