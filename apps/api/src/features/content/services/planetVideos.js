// A planet lesson's video (Ola's Add content: "MP4, MOV, WebM, AVI or MKV · up to 200 MB"). The
// kind is read from the file's first bytes, never from its name or what the browser says. Browsers
// cannot play AVI or MKV, so those are turned into MP4 on the server (src/shared/storage/videoConverter.js).

export const VIDEO_MAX_BYTES = 200 * 1024 * 1024;

/** How many first bytes are read to tell the kind. */
export const VIDEO_SNIFF_BYTES = 64;

export const VIDEO_STATUSES = ["processing", "ready", "failed"];

/** Each kind: the type it is served as, and whether it must become MP4 first. */
export const VIDEO_KINDS = {
  mp4: { mimeType: "video/mp4", convert: false },
  mov: { mimeType: "video/quicktime", convert: false },
  webm: { mimeType: "video/webm", convert: false },
  avi: { mimeType: "video/x-msvideo", convert: true },
  mkv: { mimeType: "video/x-matroska", convert: true },
};

/** What a stored video can be served as: the three kinds kept as they are. */
export const VIDEO_TYPES = ["video/mp4", "video/quicktime", "video/webm"];

// QuickTime files that do not start with "ftyp" start with one of these boxes
const QUICKTIME_BOXES = ["moov", "mdat", "wide", "free", "skip", "pnot"];

/**
 * The kind of video from its first bytes, or null when it is none of the five.
 *
 * @param {Buffer} head
 * @returns {"mp4"|"mov"|"webm"|"avi"|"mkv"|null}
 */
export function videoKind(head) {
  if (head.length < 12) return null;
  const box = head.toString("latin1", 4, 8);
  if (box === "ftyp") return head.toString("latin1", 8, 12) === "qt  " ? "mov" : "mp4";
  if (QUICKTIME_BOXES.includes(box)) return "mov";
  if (head.toString("latin1", 0, 4) === "RIFF" && head.toString("latin1", 8, 12) === "AVI ") {
    return "avi";
  }
  // Matroska and WebM share one header; its document type names which one it is
  if (head.readUInt32BE(0) === 0x1a45dfa3) {
    const header = head.toString("latin1");
    if (header.includes("webm")) return "webm";
    if (header.includes("matroska")) return "mkv";
  }
  return null;
}
