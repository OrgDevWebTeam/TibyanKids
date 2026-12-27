import express, { Router } from "express";
import { withPayments } from "../services/paymentAccount.js";
import { onPayPalEvent } from "../services/onPayPalEvent.js";
import { apiLimiter } from "../../../shared/middleware/rateLimiter.js";

// POST /webhooks/paypal: PayPal calls it, not a user, so there is no login. Its signature is checked
// before anything in it is read. Any answer but 2xx makes PayPal send the message again later.
const router = Router();

router.post(
  "/",
  apiLimiter,
  express.text({ type: "application/json", limit: "100kb" }),
  withPayments,
  async (req, res) => {
    const client = req.app.locals.paypalClient;
    const raw = typeof req.body === "string" ? req.body : "";
    let event;
    try {
      event = JSON.parse(raw);
    } catch {
      return res.status(400).json({ status: "fail", message: "Invalid JSON" });
    }
    if (!client || !(await client.isFromPayPal(req.headers, raw))) {
      return res.status(403).json({ status: "fail", message: "Not from PayPal" });
    }
    await onPayPalEvent(event);
    res.json({ status: "success" });
  },
);

export default router;
