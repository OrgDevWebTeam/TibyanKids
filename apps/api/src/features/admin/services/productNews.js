// Sends what an admin wrote to the people it is for, one email at a time. How far it is is saved after
// each one, so a server that stops goes on where it was. Each reader is looked up just before their
// email: someone who turns it off meanwhile gets nothing.
import { randomUUID } from "node:crypto";
import { setTimeout as wait } from "node:timers/promises";
import mongoose from "mongoose";
import { mailAccount } from "../../../shared/settings/mailAccount.js";
import ProductNews from "../models/ProductNews.js";
import User from "../../accounts/models/User.js";
import { mailer } from "../../../shared/email/mailer.js";
import { readersOf } from "./audience.js";
import { stopToken } from "./stopToken.js";

const EVERY_MS = 5 * 60 * 1000;
const HELD_MS = 2 * 60 * 1000;
const GIVE_UP_MS = 3 * 24 * 60 * 60 * 1000;
// Resend takes 2 emails a second; the codes and reminders need room too
const GAP_MS = 1000;
const FIRST_ID = new mongoose.Types.ObjectId("0".repeat(24));

/** Emails one piece of news in parts; only one server sends it at a time. */
export async function sendNews(newsId) {
  const holder = randomUUID();
  for (;;) {
    const now = new Date();
    const news = await ProductNews.findOneAndUpdate(
      {
        _id: newsId,
        status: "sending",
        $or: [{ holder: null }, { holder }, { heldUntil: { $lte: now } }],
      },
      { $set: { holder, heldUntil: new Date(now.getTime() + HELD_MS) } },
      { returnDocument: "after" },
    ).lean();
    if (!news) return;
    const mine = { _id: newsId, holder };

    const reader = await User.findOne({
      ...readersOf(news.kind),
      _id: {
        ...(news.to ? { $in: news.to } : {}),
        $gt: news.lastUserId ?? FIRST_ID,
      },
    })
      .sort({ _id: 1 })
      .select("email")
      .lean();
    if (!reader) {
      await ProductNews.updateOne(mine, {
        $set: { status: "sent", finishedAt: now, holder: null, to: [] },
      });
      return;
    }

    let result = "sent";
    try {
      const gone = await mailer.sendNewsEmail({
        to: reader.email,
        key: `${newsId}/${reader._id}`,
        token: stopToken(reader._id, news.kind),
        news,
      });
      // A test address that belongs to nobody got nothing
      if (gone === false) result = "failed";
    } catch (error) {
      console.error(`Product news ${newsId} to ${reader._id} failed: ${error.message}`);
      // Not about this address: the same reader is tried again by the job
      if (error.tryLater) {
        const over = now - news.createdAt > GIVE_UP_MS;
        await ProductNews.updateOne(mine, {
          $set: { holder: null, ...(over ? { status: "stopped", finishedAt: now, to: [] } : {}) },
        });
        return;
      }
      result = "failed";
    }
    await ProductNews.updateOne(mine, {
      $set: { lastUserId: reader._id },
      $inc: { [result]: 1 },
    });
    if (mailAccount()) await wait(GAP_MS);
  }
}

/** Never throws: the news is saved, and the job goes on with it. */
export async function sendNewsSafely(newsId) {
  try {
    await sendNews(newsId);
  } catch (error) {
    console.error(`Product news ${newsId} stopped: ${error.message}`);
  }
}

/** Goes on with the news that is not all sent. */
export async function sendWaitingNews() {
  const waiting = await ProductNews.find({ status: "sending" })
    .sort({ _id: 1 })
    .select("_id")
    .lean();
  for (const { _id } of waiting) await sendNewsSafely(_id);
}

/** Sends waiting news now and then, one run at a time. */
export function startProductNews() {
  let running = false;
  const run = async () => {
    if (running) return;
    running = true;
    try {
      await sendWaitingNews();
    } catch (error) {
      console.error("The product news job failed:", error.message);
    } finally {
      running = false;
    }
  };
  void run();
  setInterval(run, EVERY_MS).unref();
}
