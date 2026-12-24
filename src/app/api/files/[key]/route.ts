import { prisma } from "@/lib/prisma";
import { requireAssetAccess } from "@/server/auth/access";
import { requireInternalAuth } from "@/server/auth/internal";
import { NotFoundError } from "@/server/errors";
import { apiRoute } from "@/server/http/route";
import { LOCAL_KEY_PREFIX, readLocalFile } from "@/server/storage";

type Ctx = { params: Promise<{ key: string }> };

/** Serves locally stored uploads to the owning user (local storage driver). */
export const GET = apiRoute<Ctx>(
  "api.files.get",
  async (_request, { params }) => {
    const auth = await requireInternalAuth();
    const { key } = await params;

    const asset = await prisma.sourceAsset.findUnique({
      where: { utKey: `${LOCAL_KEY_PREFIX}${key}` },
      select: { id: true, mimeType: true, originalFileName: true },
    });
    if (!asset) throw new NotFoundError("File", "FILE_NOT_FOUND");
    await requireAssetAccess(asset.id, auth.clerkUserId);

    const bytes = await readLocalFile(key);
    const fileName = (asset.originalFileName ?? key).replace(/"/g, "");

    return new Response(new Uint8Array(bytes), {
      headers: {
        "Content-Type": asset.mimeType ?? "application/octet-stream",
        "Content-Length": String(bytes.byteLength),
        "Content-Disposition": `inline; filename="${fileName}"`,
        "Cache-Control": "private, max-age=3600",
        "X-Content-Type-Options": "nosniff",
      },
    });
  },
  { fallbackMessage: "Failed to load the file." },
);
