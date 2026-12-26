import mongoose from "mongoose";
import dns from "node:dns";
import app from "./app.js";
import config from "./config/env.js";
import { startSettings } from "./config/platformSettings.js";
import { startRecordingCleanup } from "./utils/recordingRemoval.js";
import { startDailySummaries } from "./summaries/dailySummaries.js";
import { startWeeklyInsights } from "./summaries/weeklyInsights.js";
import { startDailyPlans } from "./planner/dailyPlans.js";
import { startSessionTimer } from "./quran/quranSessions.js";
import { startSessionNotes } from "./notes/sessionNotes.js";
import { startLessonReminders } from "./teaching/lessonReminders.js";
import { startAssigningStudents } from "./teaching/assignAtStart.js";
import { startRecordingExpiry } from "./controllers/sessionRecordingController.js";
import { startProductNews } from "./news/productNews.js";
import { startPlanLessons } from "./teaching/planLessons.js";
import { startTaskReminders } from "./tasks/taskReminders.js";
import { startBilling } from "./billing/billingJob.js";
import { startTomorrowNotices } from "./teaching/teacherNotices.js";
import { failUnfinishedVideos } from "./controllers/planetVideoController.js";
import { startReferenceUploads } from "./quran/referenceUploads.js";
import { startArabicContent } from "./arabic/arabicContent.js";
import { seedPlacementBank } from "./placement/placementBank.js";

process.on("uncaughtException", (err) => {
  if (err) {
    console.log(err.name, err.message);
  } else {
    console.log(err);
  }
  console.log("UNCAUGHT EXCEPTION! 💥 Shutting down...");
  process.exit(1);
});

dns.setServers(["8.8.8.8", "1.1.1.1"]);
mongoose.connect(config.databaseUrl).then(async () => {
  console.log("CONNECTED TO DB ✅");
  // Before the jobs: they follow the platform's time zone
  await startSettings();
  // The surahs the content admin uploaded, before children ask for their ayat
  await startReferenceUploads();
  await startArabicContent();
  startRecordingCleanup();
  startDailySummaries();
  startWeeklyInsights();
  startDailyPlans();
  startSessionTimer();
  startSessionNotes();
  startLessonReminders();
  startAssigningStudents();
  startRecordingExpiry();
  startTomorrowNotices();
  startTaskReminders();
  startBilling(app.locals);
  startPlanLessons();
  startProductNews();
  // The placement test's bank: placement_items.json becomes release 1, once (placementBank.js). A
  // failure here is not fatal: the first placement started tries again.
  seedPlacementBank().catch((error) => console.error("Placement bank seed:", error.message));
  // A video being made ready when the server stopped never finishes: mark it failed
  failUnfinishedVideos().catch((error) => console.error("Unfinished videos:", error.message));
});

const port = config.port;
const server = app.listen(port, () => {
  console.log(`App running on port: ${port}...`);
});
// A session video of up to SESSION_VIDEO_MAX_MB takes longer than Node's 5 minutes on a slow line
server.requestTimeout = 60 * 60 * 1000;

process.on("unhandledRejection", (err) => {
  if (err instanceof Error) {
    console.log(err.name, err.message);
  } else {
    console.log(err);
  }
  console.log("UNHANDLED REJECTION! 💥 Shutting down...");
  server.close(() => {
    process.exit(1);
  });
});
