import { createHmac, createHash } from "node:crypto";
import { readdir, readFile, stat } from "node:fs/promises";
import { join, relative, sep } from "node:path";

const bucket = process.env.R2_BUCKET ?? "cdn-quran";
const accountId = requiredEnv("R2_ACCOUNT_ID");
const accessKeyId = requiredEnv("R2_ACCESS_KEY_ID");
const secretAccessKey = requiredEnv("R2_SECRET_ACCESS_KEY");
const endpoint =
  process.env.R2_ENDPOINT ?? `https://${accountId}.r2.cloudflarestorage.com`;
const distRoot = process.env.R2_DIST_ROOT ?? "dist";
const sourceRoot = process.env.R2_SOURCE_ROOT ?? "dist/quran-mushaf/v1";
const concurrency = Number(process.env.R2_UPLOAD_CONCURRENCY ?? 12);
const includeAllFiles = process.env.R2_INCLUDE_ALL_FILES === "1";
const cacheControl =
  process.env.R2_CACHE_CONTROL ?? "public, max-age=31536000, immutable";

type UploadFile = {
  filePath: string;
  key: string;
  contentType: string;
  size: number;
};

async function main() {
  const files = await collectFiles(sourceRoot);
  let uploaded = 0;
  let next = 0;
  const startedAt = Date.now();

  console.log(`Uploading ${files.length} file(s) to r2://${bucket}`);

  const workers = Array.from(
    { length: Math.min(concurrency, files.length) },
    async () => {
      while (next < files.length) {
        const file = files[next++];
        await putWithRetry(file);
        uploaded++;
        if (uploaded % 50 === 0 || uploaded === files.length) {
          const seconds = Math.round((Date.now() - startedAt) / 1000);
          console.log(`uploaded remote ${uploaded}/${files.length} (${seconds}s)`);
        }
      }
    },
  );

  await Promise.all(workers);
}

async function collectFiles(root: string): Promise<UploadFile[]> {
  const all = await walk(root);
  const productionFiles = includeAllFiles
    ? all
    : all.filter(
        (filePath) =>
          filePath.endsWith("/manifest.json") ||
          filePath.includes("/pages/") ||
          filePath.includes("/layouts/") ||
          filePath.includes("/webp/"),
      );

  const files = await Promise.all(
    productionFiles.map(async (filePath) => {
      const size = (await stat(filePath)).size;
      return {
        filePath,
        key: toKey(relative(distRoot, filePath)),
        contentType: contentTypeFor(filePath),
        size,
      };
    }),
  );

  return files.sort((a, b) => a.key.localeCompare(b.key));
}

async function walk(dir: string): Promise<string[]> {
  const entries = await readdir(dir, { withFileTypes: true });
  const nested = await Promise.all(
    entries.map(async (entry) => {
      const fullPath = join(dir, entry.name);
      if (entry.isDirectory()) return walk(fullPath);
      if (entry.isFile()) return [fullPath];
      return [];
    }),
  );

  return nested.flat();
}

async function putWithRetry(file: UploadFile) {
  let lastError: unknown;

  for (let attempt = 1; attempt <= 5; attempt++) {
    try {
      await putObject(file);
      return;
    } catch (error) {
      lastError = error;
      await sleep(attempt * 750);
    }
  }

  throw lastError;
}

async function putObject(file: UploadFile) {
  const body = await readFile(file.filePath);
  const payloadHash = sha256Hex(body);
  const now = new Date();
  const amzDate = toAmzDate(now);
  const dateStamp = amzDate.slice(0, 8);
  const encodedKey = file.key.split("/").map(encodeURIComponent).join("/");
  const pathname = `/${bucket}/${encodedKey}`;
  const url = new URL(pathname, endpoint);
  const host = url.host;

  const headers: Record<string, string> = {
    "cache-control": cacheControl,
    "content-length": String(file.size),
    "content-type": file.contentType,
    host,
    "x-amz-content-sha256": payloadHash,
    "x-amz-date": amzDate,
  };

  const signedHeaders = Object.keys(headers).sort().join(";");
  const canonicalHeaders = Object.keys(headers)
    .sort()
    .map((name) => `${name}:${headers[name].trim()}\n`)
    .join("");
  const canonicalRequest = [
    "PUT",
    pathname,
    "",
    canonicalHeaders,
    signedHeaders,
    payloadHash,
  ].join("\n");
  const credentialScope = `${dateStamp}/auto/s3/aws4_request`;
  const stringToSign = [
    "AWS4-HMAC-SHA256",
    amzDate,
    credentialScope,
    sha256Hex(canonicalRequest),
  ].join("\n");
  const signature = hmacHex(signingKey(secretAccessKey, dateStamp), stringToSign);

  headers.authorization = [
    `AWS4-HMAC-SHA256 Credential=${accessKeyId}/${credentialScope}`,
    `SignedHeaders=${signedHeaders}`,
    `Signature=${signature}`,
  ].join(", ");

  const response = await fetch(url, {
    method: "PUT",
    headers,
    body,
  });

  if (!response.ok) {
    throw new Error(`${response.status} ${response.statusText}: ${await response.text()}`);
  }
}

function signingKey(secret: string, dateStamp: string) {
  const kDate = hmac(Buffer.from(`AWS4${secret}`, "utf8"), dateStamp);
  const kRegion = hmac(kDate, "auto");
  const kService = hmac(kRegion, "s3");
  return hmac(kService, "aws4_request");
}

function hmac(key: Buffer, data: string) {
  return createHmac("sha256", key).update(data, "utf8").digest();
}

function hmacHex(key: Buffer, data: string) {
  return createHmac("sha256", key).update(data, "utf8").digest("hex");
}

function sha256Hex(data: Buffer | string) {
  return createHash("sha256").update(data).digest("hex");
}

function toAmzDate(date: Date) {
  return date.toISOString().replace(/[:-]|\.\d{3}/g, "");
}

function contentTypeFor(filePath: string) {
  if (filePath.endsWith(".svg")) return "image/svg+xml";
  if (filePath.endsWith(".webp")) return "image/webp";
  if (filePath.endsWith(".json")) return "application/json";
  if (filePath.endsWith(".html")) return "text/html; charset=utf-8";
  if (filePath.split(sep).includes("tafsir")) {
    return "application/json; charset=utf-8";
  }
  return "application/octet-stream";
}

function toKey(path: string) {
  return path.split(sep).join("/");
}

function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function requiredEnv(name: string) {
  const value = process.env[name];
  if (!value) throw new Error(`Missing ${name}`);
  return value;
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
