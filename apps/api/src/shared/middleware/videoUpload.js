import { randomUUID } from "node:crypto";
import { tmpdir } from "node:os";
import path from "node:path";
import multer from "multer";
import config from "../settings/env.js";

// The kinds of video a phone or a computer records, and Google Meet saves
export const VIDEO_TYPES = ["video/mp4", "video/webm", "video/quicktime"];

// A video can be a gigabyte, so it goes to a temporary file, never into memory. The controller
// encrypts it into the store and deletes the temporary file, whatever happens. The server makes up
// the file's name and keeps its path in req.videoPath, apart from what the user sent (req.file).
const upload = multer({
  storage: multer.diskStorage({
    destination: tmpdir(),
    filename: (req, _file, done) => {
      const name = `${randomUUID()}.upload`;
      req.videoPath = path.join(tmpdir(), name);
      done(null, name);
    },
  }),
  limits: { fileSize: config.sessionVideoMaxBytes, files: 1, fields: 0 },
  fileFilter: (_req, file, done) => done(null, VIDEO_TYPES.includes(file.mimetype)),
}).single("video");

/** Reads one "video" file of a multipart form into req.file, saved at req.videoPath. */
export default function videoUpload(req, res, next) {
  upload(req, res, (error) => {
    if (!error) return next();
    if (error instanceof multer.MulterError && error.code === "LIMIT_FILE_SIZE") {
      return res.status(413).json({ status: "fail", message: "The video is too large" });
    }
    return res.status(400).json({ status: "fail", message: "Invalid video upload" });
  });
}
