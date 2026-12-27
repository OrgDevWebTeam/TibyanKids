// The kind of a sound file, read from its first bytes and not from what the sender says it is. Only
// what browsers and phones record. null for anything else, such as a page or a picture.
export function audioTypeOf(buffer) {
  const text = (from, to) => buffer.toString("latin1", from, to);
  if (buffer.length < 12) return null;
  if (buffer.readUInt32BE(0) === 0x1a45dfa3) return "audio/webm";
  if (text(0, 4) === "OggS") return "audio/ogg";
  if (text(0, 4) === "RIFF" && text(8, 12) === "WAVE") return "audio/wav";
  if (text(4, 8) === "ftyp") return "audio/mp4";
  if (text(0, 3) === "ID3") return "audio/mpeg";
  // The 11 set bits that start an MP3 or AAC frame. The layer bits tell them apart: 00 is AAC.
  if (buffer[0] === 0xff && (buffer[1] & 0xe0) === 0xe0) {
    return (buffer[1] & 0x06) === 0 ? "audio/aac" : "audio/mpeg";
  }
  return null;
}
