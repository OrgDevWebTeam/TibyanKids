import multer from "multer";
import AppError from "../AppError.js";

const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: 20 * 1024 * 1024,
    files: 1,
    fields: 0,
  },
}).single("file");

/** Takes a file of the content, up to its size limit. */
export default function contentMediaUpload(req, res, next) {
  upload(req, res, (error) => {
    if (error?.code === "LIMIT_FILE_SIZE") {
      return next(new AppError(413, "The file is too large"));
    }

    if (error) {
      return next(new AppError(400, "Invalid media upload"));
    }

    if (!req.file || !req.file.size) {
      return next(new AppError(400, "A file is required"));
    }

    next();
  });
}
