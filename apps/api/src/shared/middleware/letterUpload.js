import multer from "multer";

// A letter's name or sound: a second or two of audio
export const MAX_LETTER_BYTES = 1024 * 1024;

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_LETTER_BYTES, files: 1, fields: 1 },
}).single("audio");

// Reads one "audio" file of a multipart form into req.file
export default function letterUpload(req, res, next) {
  upload(req, res, (error) => {
    if (!error) return next();
    if (error instanceof multer.MulterError && error.code === "LIMIT_FILE_SIZE") {
      return res
        .status(413)
        .json({ status: "fail", message: "The file is too large (1 MB at most)" });
    }
    return res.status(400).json({ status: "fail", message: "Invalid audio upload" });
  });
}
