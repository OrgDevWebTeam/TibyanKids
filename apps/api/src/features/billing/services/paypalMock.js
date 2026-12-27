import { randomUUID } from "node:crypto";
import { showCard } from "./paypalAnswers.js";

// What a pretend setup was for, kept in its own id because the mock remembers nothing
const MOCK_SETUP = /^MOCK-card-([A-Z]+)-(\d{4})-(\d{4}-\d{2})-/;

const MOCK_CARD = { brand: "VISA", last_digits: "1111", expiry: "2030-12" };

/** The pretend card that is always declined: 4000 0000 0000 0002. */
const MOCK_DECLINED = "0002";

/**
 * PayPal without PayPal, for development: every setup is approved and every payment is paid, except
 * with the card that ends in 0002.
 */
export const createMockClient = () => ({
  isMock: true,
  startSetup: async ({ returnUrl }) => ({ id: `MOCK-${randomUUID()}`, approveUrl: returnUrl }),
  startCardSetup: async ({ testCard = {} } = {}) => {
    const { brand, last_digits: digits, expiry } = { ...MOCK_CARD, ...testCard };
    return { id: ["MOCK", "card", brand, digits, expiry, randomUUID()].join("-") };
  },
  finishSetup: async (setupId) => {
    const vaultId = `mock-${setupId}`;
    const [, brand, digits, expiry] = MOCK_SETUP.exec(setupId) ?? [];
    if (!brand) return { vaultId, provider: "paypal", label: "pa•••@example.com" };
    return { vaultId, ...showCard({ brand, last_digits: digits, expiry }) };
  },
  charge: async ({ paymentId, vaultId }) =>
    MOCK_SETUP.exec(vaultId?.replace(/^mock-/, ""))?.[2] === MOCK_DECLINED
      ? { status: "failed", reason: "INSTRUMENT_DECLINED" }
      : { status: "paid", orderId: `MOCK-O-${paymentId}`, captureId: `MOCK-C-${paymentId}` },
  readOrder: async (orderId) => ({ status: "paid", orderId, captureId: orderId }),
  refund: async ({ key }) => ({ status: "done", refundId: `MOCK-R-${key}`, totalCents: null }),
  readRefund: async (refundId) => ({ status: "done", refundId, totalCents: null }),
  isUntouched: async () => true,
  removeMethod: async () => {},
  isFromPayPal: async () => false,
});
