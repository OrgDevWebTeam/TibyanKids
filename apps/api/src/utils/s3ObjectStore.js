// Keeps files in an S3 bucket, such as Cloudflare R2. It has the same four actions as the local
// store, so the rest of the app does not know which one it uses. Recordings and
// profile pictures each need a bucket of their own (src/config/photoRules.js).
import {
  DeleteObjectCommand,
  GetObjectCommand,
  ListObjectsV2Command,
  PutObjectCommand,
  S3Client,
} from "@aws-sdk/client-s3";

// The access keys are not passed in: the SDK reads AWS_ACCESS_KEY_ID and AWS_SECRET_ACCESS_KEY.
// Tests pass their own `client`.
export function createS3ObjectStore({ bucket, region, endpoint, client }) {
  const s3 =
    client ??
    new S3Client({
      region,
      endpoint,
      // A provider other than AWS, or a server on this computer, has no address per bucket
      forcePathStyle: Boolean(endpoint),
      // R2 does not accept the checksums that newer versions of the SDK add by default
      requestChecksumCalculation: "WHEN_REQUIRED",
      responseChecksumValidation: "WHEN_REQUIRED",
    });

  return {
    async put(key, data) {
      await s3.send(
        new PutObjectCommand({
          Bucket: bucket,
          Key: key,
          Body: data,
          ContentType: "application/octet-stream",
        }),
      );
    },

    // The file, or null when it is not there
    async get(key) {
      try {
        const answer = await s3.send(new GetObjectCommand({ Bucket: bucket, Key: key }));
        return Buffer.from(await answer.Body.transformToByteArray());
      } catch (error) {
        if (error.name === "NoSuchKey") return null;
        throw error;
      }
    },

    // Deleting a file that is already gone is not an error in S3
    async remove(key) {
      await s3.send(new DeleteObjectCommand({ Bucket: bucket, Key: key }));
    },

    // The name of every file and when it was saved. S3 answers in pages of up to 1000 files.
    async list() {
      const files = [];
      let ContinuationToken;
      do {
        const page = await s3.send(new ListObjectsV2Command({ Bucket: bucket, ContinuationToken }));
        for (const { Key, LastModified } of page.Contents ?? []) {
          files.push({ key: Key, savedAt: LastModified });
        }
        ContinuationToken = page.NextContinuationToken;
      } while (ContinuationToken);
      return files;
    },
  };
}
