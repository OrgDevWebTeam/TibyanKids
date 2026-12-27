// Turns an uploaded file into a small picture that is safe to store
import sharp from "sharp";
import AppError from "../AppError.js";
import { CHILD_PHOTO_MAX_BYTES } from "../constants.js";

const ALLOWED_TYPES = ["jpeg", "png", "webp"];
const SIZE = 512;
const NOT_A_PICTURE = "The picture must be a JPEG, PNG or WebP image";

/** Makes a small clean picture, without what the camera wrote in it. */
export async function processPhoto(input) {
  let output;

  try {
    const image = sharp(input, { limitInputPixels: 50_000_000 });
    const { format } = await image.metadata();
    if (!ALLOWED_TYPES.includes(format)) throw new AppError(400, NOT_A_PICTURE);

    output = await image
      .rotate()
      .resize(SIZE, SIZE, { fit: "cover" })
      .webp({ quality: 80 })
      .toBuffer();
  } catch {
    throw new AppError(400, NOT_A_PICTURE);
  }

  if (output.length > CHILD_PHOTO_MAX_BYTES) {
    throw new AppError(413, "The picture is too large");
  }
  return output;
}
