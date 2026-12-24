import { NextResponse } from "next/server";

import { requireSessionAccess } from "@/server/auth/access";
import { requireInternalAuth } from "@/server/auth/internal";
import { AppError, BadRequestError } from "@/server/errors";
import { apiRoute } from "@/server/http/route";
import { persistFileAsset } from "@/server/services/assets";
import { getStorageDriver, saveLocalFile } from "@/server/storage";
import {
  detectSourceType,
  isAcceptedSourceMimeType,
  MAX_FILES_PER_UPLOAD,
  MAX_UPLOAD_BYTES,
} from "@/server/validators/assets";

type Ctx = { params: Promise<{ sessionId: string }> };

function formatMb(bytes: number) {
  return `${Math.round(bytes / (1024 * 1024))} MB`;
}

/**
 * Local-storage upload endpoint (multipart/form-data, field "files").
 * Used when no UPLOADTHING_TOKEN is configured; mirrors the UploadThing
 * "mixedUploader" route's validation.
 */
export const POST = apiRoute<Ctx>(
  "api.sessions.uploads.post",
  async (request, { params }) => {
    const auth = await requireInternalAuth();
    const { sessionId } = await params;
    await requireSessionAccess(sessionId, auth.clerkUserId);

    if (getStorageDriver() !== "local") {
      throw new AppError(
        "LOCAL_UPLOADS_DISABLED",
        "This server stores uploads with UploadThing; local uploads are disabled.",
        { status: 409 },
      );
    }

    let form: FormData;
    try {
      form = await request.formData();
    } catch {
      throw new BadRequestError("Expected a multipart/form-data upload.");
    }

    const files = form
      .getAll("files")
      .filter((v): v is File => v instanceof File);
    if (files.length === 0)
      throw new BadRequestError("No files were uploaded.");
    if (files.length > MAX_FILES_PER_UPLOAD) {
      throw new BadRequestError(
        `Upload at most ${MAX_FILES_PER_UPLOAD} files at a time.`,
      );
    }

    // Validate everything before writing anything.
    const prepared = files.map((file) => {
      if (!isAcceptedSourceMimeType(file.type)) {
        throw new BadRequestError(
          `"${file.name}" is not a supported file type (${file.type || "unknown"}). Upload images, PDFs, or audio.`,
          "UNSUPPORTED_FILE_TYPE",
        );
      }
      const sourceType = detectSourceType(file.type);
      const limit =
        MAX_UPLOAD_BYTES[sourceType as keyof typeof MAX_UPLOAD_BYTES];
      if (limit && file.size > limit) {
        throw new AppError(
          "FILE_TOO_LARGE",
          `"${file.name}" is larger than the ${formatMb(limit)} limit for this file type.`,
          { status: 413 },
        );
      }
      return { file, sourceType };
    });

    const assets = [];
    for (const { file, sourceType } of prepared) {
      const stored = await saveLocalFile({
        bytes: new Uint8Array(await file.arrayBuffer()),
        fileName: file.name,
      });
      assets.push(
        await persistFileAsset({
          sessionId,
          sourceType,
          utKey: stored.storageKey,
          ufsUrl: stored.url,
          mimeType: file.type,
          fileSizeBytes: file.size,
          originalFileName: file.name,
          routeSlug: "localUploader",
        }),
      );
    }

    return NextResponse.json({ assets }, { status: 201 });
  },
  { fallbackMessage: "Upload failed. Please try again." },
);
