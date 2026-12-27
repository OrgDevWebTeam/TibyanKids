// Turns an AVI or MKV planet video into an MP4 that every browser plays, with ffmpeg. ffmpeg runs
// only when FFMPEG_PATH names it (the API's Docker image installs it); without it, AVI and MKV are
// refused. It reads only the server's own temporary file: no shell, a fixed list of arguments, local
// files only, one input format, and a time limit.
import { spawn } from "node:child_process";
import config from "../settings/env.js";

/** The longest a conversion may run. */
const CONVERT_TIMEOUT_MS = 20 * 60 * 1000;

const INPUT_FORMAT = { avi: "avi", mkv: "matroska" };

/** "Duration: 00:01:30.04" in ffmpeg's report, as seconds. */
function durationFrom(report) {
  const found = /Duration: (\d+):(\d{2}):(\d{2}(?:\.\d+)?)/.exec(report);
  if (!found) return null;
  const [, hours, minutes, seconds] = found;
  return Math.round(Number(hours) * 3600 + Number(minutes) * 60 + Number(seconds));
}

async function runFfmpeg({ input, output, kind }) {
  const args = [
    "-nostdin",
    "-hide_banner",
    "-y",
    "-protocol_whitelist",
    "file",
    "-f",
    INPUT_FORMAT[kind],
    "-i",
    input,
    "-map",
    "0:v:0",
    "-map",
    "0:a:0?",
    "-c:v",
    "libx264",
    "-preset",
    "veryfast",
    "-crf",
    "23",
    "-pix_fmt",
    "yuv420p",
    "-c:a",
    "aac",
    "-b:a",
    "128k",
    "-movflags",
    "+faststart",
    "-threads",
    "2",
    "-f",
    "mp4",
    output,
  ];

  return new Promise((resolve, reject) => {
    const ffmpeg = spawn(config.ffmpegPath, args, { stdio: ["ignore", "ignore", "pipe"] });
    let report = "";
    ffmpeg.stderr.on("data", (chunk) => {
      // Only the start holds the duration; the rest is progress
      if (report.length < 20000) report += chunk;
    });
    const timer = setTimeout(() => ffmpeg.kill("SIGKILL"), CONVERT_TIMEOUT_MS);
    ffmpeg.on("error", (error) => {
      clearTimeout(timer);
      reject(error);
    });
    ffmpeg.on("close", (code) => {
      clearTimeout(timer);
      if (code === 0) resolve({ durationSeconds: durationFrom(report) });
      else reject(new Error(`ffmpeg stopped with code ${code}`));
    });
  });
}

let converter = runFfmpeg;

/** Whether this server can turn AVI and MKV into MP4. */
export const canConvertVideos = () => converter !== runFfmpeg || Boolean(config.ffmpegPath);

/**
 * Converts `input` (an AVI or MKV) into the MP4 file `output`.
 *
 * @returns {Promise<{ durationSeconds: number|null }>}
 */
export const convertToMp4 = (job) => converter(job);

/** Tests use their own converter, so they need no ffmpeg. Passing nothing restores ffmpeg. */
export function useVideoConverter(fake) {
  converter = fake ?? runFfmpeg;
}
