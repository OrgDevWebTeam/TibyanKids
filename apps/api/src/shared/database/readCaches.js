import config from "../settings/env.js";
import { createCache } from "./cache.js";

const options = { ttlMs: config.cacheTtlSeconds * 1000, maxEntries: 500 };

// Only data that is the same for everyone who may see it. Each one is cleared when it changes.
export const competencyCache = createCache(options);
export const publishedContentCache = createCache(options);
// The placement bank's releases (src/features/placement/services/placementBank.js)
export const placementBankCache = createCache(options);
