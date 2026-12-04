import "server-only";
import { randomUUID } from "node:crypto";
import sharp from "sharp";
import { put } from "@vercel/blob";
import { HttpError } from "@/lib/hub/security";

export const MAX_UPLOAD_BYTES = 4 * 1024 * 1024;
const TYPES = new Set(["image/jpeg", "image/png", "image/webp"]);

export function uploadsConfigured() {
  return !!process.env.BLOB_READ_WRITE_TOKEN;
}

/**
 * Validates an uploaded image, re-encodes it (max 1600 px, WebP, EXIF/GPS removed)
 * and stores it in Vercel Blob (free tier). Returns the public URL.
 */
export async function uploadImage(file: unknown, folder: "places" | "reviews" | "guides" | "events") {
  if (!uploadsConfigured())
    throw new HttpError(503, "Photo upload is not set up yet: add BLOB_READ_WRITE_TOKEN in Vercel (Storage → Blob).");
  if (!(file instanceof File) || file.size === 0) throw new HttpError(400, "Choose a photo to upload.");
  if (!TYPES.has(file.type)) throw new HttpError(400, "Use a JPG, PNG or WebP photo.");
  if (file.size > MAX_UPLOAD_BYTES) throw new HttpError(413, "The photo is larger than 4 MB.");
  let image: Buffer;
  try {
    image = await sharp(Buffer.from(await file.arrayBuffer()), { limitInputPixels: 40_000_000 })
      .rotate()
      .resize({ width: 1600, height: 1600, fit: "inside", withoutEnlargement: true })
      .webp({ quality: 80 })
      .toBuffer();
  } catch {
    throw new HttpError(400, "This file is not a readable image.");
  }
  const blob = await put(`${folder}/${randomUUID()}.webp`, image, {
    access: "public",
    contentType: "image/webp",
    addRandomSuffix: false,
  }).catch(() => {
    throw new HttpError(503, "Photo storage is unavailable right now. Please try again.");
  });
  return blob.url;
}
