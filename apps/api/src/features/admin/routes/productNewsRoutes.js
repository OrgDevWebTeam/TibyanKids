import { Router } from "express";
import { z } from "zod";
import User from "../../accounts/models/User.js";
import { apiLimiter } from "../../../shared/middleware/rateLimiter.js";
import validate from "../../../shared/middleware/validate.js";
import { readStopToken } from "../services/stopToken.js";
import AppError from "../../../shared/AppError.js";
import { noteAudit } from "../../../shared/security/audit.js";

const router = Router();

// POST /product-news/stop: the link of a news email or an offer, without signing in. The page asks first, because
// mail apps open links by themselves to check them.
router.post(
  "/stop",
  apiLimiter,
  validate(z.strictObject({ token: z.string().max(100) })),
  async (req, res) => {
    const stop = readStopToken(req.body.token);
    if (!stop) throw new AppError(400, "This link is not valid", "bad_link");
    await User.updateOne(
      { _id: stop.userId },
      {
        $set:
          stop.kind === "offer"
            ? { "preferences.offersStoppedAt": new Date() }
            : {
                "preferences.notifications.productNews": false,
                "preferences.productNewsConsentAt": null,
              },
      },
    );
    // Whoever has the link did it, signed in or not
    await noteAudit({
      action: "account.notifications_updated",
      target: { type: "User", id: stop.userId },
      meta: { newValue: stop.kind === "offer" ? "offers: off" : "productNews: off" },
    });
    res.status(200).json({ status: "success" });
  },
);

export default router;
