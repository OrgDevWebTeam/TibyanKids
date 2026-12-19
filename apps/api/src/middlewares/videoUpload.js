import { tmpdir } from "node:os";
import multer from "multer";
import config from "../config/env.js";

// The kinds of video a phone or a computer records, and Google Meet saves
export const VIDEO_TYPES = ["video/mp4", "video/webm", "video/quicktime"];

// A video can be a gigabyte, so it goes to a temporary file, never into memory. The controller
// encrypts it into the store and deletes the temporary file, whatever happens.
const upload = multer({
  storage: multer.diskStorage({ destination: tmpdir() }),
  limits: { fileSize: config.sessionVideoMaxBytes, files: 1, fields: 0 },
  fileFilter: (_req, file, done) => done(null, VIDEO_TYPES.includes(file.mimetype)),
}).single("video");

/** Reads one "video" file of a multipart form into req.file. */
export default function videoUpload(req, res, next) {
  upload(req, res, (error) => {
    if (!error) return next();
    if (error instanceof multer.MulterError && error.code === "LIMIT_FILE_SIZE") {
      return res.status(413).json({ status: "fail", message: "The video is too large" });
    }
    return res.status(400).json({ status: "fail", message: "Invalid video upload" });
  });
}
