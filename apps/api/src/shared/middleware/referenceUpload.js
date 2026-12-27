import multer from "multer";

// Same limit as the AI service's reference check: a reciter's ayah is up to 30 seconds of mp3
export const MAX_REFERENCE_BYTES = 10 * 1024 * 1024;

// The file stays in memory until it passed its check (src/features/quran/controllers/referenceRecitationController.js)
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_REFERENCE_BYTES, files: 1, fields: 5 },
}).single("audio");

// Reads one "audio" file of a multipart form into req.file
export default function referenceUpload(req, res, next) {
  upload(req, res, (error) => {
    if (!error) return next();
    if (error instanceof multer.MulterError && error.code === "LIMIT_FILE_SIZE") {
      return res
        .status(413)
        .json({ status: "fail", message: "The file is too large (10 MB at most)" });
    }
    return res.status(400).json({ status: "fail", message: "Invalid audio upload" });
  });
}
