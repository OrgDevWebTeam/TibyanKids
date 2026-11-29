import multer from "multer";
import AppError from "../utils/AppError.js";
import { CHILD_PHOTO_MAX_UPLOAD_BYTES } from "../constants/index.js";

// The file stays in memory. Only the processed picture is ever written to disk.
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: CHILD_PHOTO_MAX_UPLOAD_BYTES, files: 1, fields: 0 },
}).single("photo");

// Reads one file called "photo" into req.file
export default function photoUpload(req, res, next) {
  upload(req, res, (error) => {
    if (error?.code === "LIMIT_FILE_SIZE") {
      return next(new AppError(413, "The picture is too large"));
    }
    if (error) return next(new AppError(400, "Invalid picture upload"));
    if (!req.file) return next(new AppError(400, "A picture is required"));
    next();
  });
}
