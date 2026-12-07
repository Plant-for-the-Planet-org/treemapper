// app/api/upload-image/route.ts
//
// Relays a browser upload to a presigned storage URL (the server's
// /upload/presign answer). The browser cannot PUT to R2 directly without a
// bucket CORS rule, which is why this hop exists.
//
// This route is reachable without sign-in, so it must only ever talk to our
// storage. It used to fetch whatever `uploadUrl` it was handed, which made it
// an open proxy: anyone could make this server send requests to internal
// addresses or to any host on the internet.
import { NextRequest, NextResponse } from 'next/server';

// Presigned URLs from r2.service.ts are path-style on the R2 endpoint, e.g.
// https://<account>.r2.cloudflarestorage.com/<bucket>/<key>?X-Amz-...
const ALLOWED_HOST_SUFFIXES = ['.r2.cloudflarestorage.com'];

// Images only; keep in step with what the presign endpoint allows.
const MAX_UPLOAD_BYTES = 25 * 1024 * 1024;

function isAllowedUploadUrl(raw: string): boolean {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    return false;
  }
  if (url.protocol !== 'https:') return false;
  if (url.username || url.password || url.port) return false;
  const host = url.hostname.toLowerCase();
  if (!ALLOWED_HOST_SUFFIXES.some((suffix) => host.endsWith(suffix))) return false;
  // A presigned URL always carries a signature; anything else is not one.
  return url.searchParams.has('X-Amz-Signature');
}

const fail = (status: number, error: string) =>
  NextResponse.json({ success: false, error }, { status });

export async function PUT(req: NextRequest) {
  const uploadUrl = new URL(req.url).searchParams.get('uploadUrl');
  if (!uploadUrl) return fail(400, 'Upload URL is required');
  if (!isAllowedUploadUrl(uploadUrl)) return fail(400, 'Upload URL is not allowed');

  const declaredLength = Number(req.headers.get('content-length') ?? 0);
  if (declaredLength > MAX_UPLOAD_BYTES + 64 * 1024) {
    return fail(413, 'File is too large');
  }

  try {
    const formData = await req.formData();
    const file = formData.get('file');
    if (!(file instanceof File)) return fail(400, 'No file provided');
    if (file.size > MAX_UPLOAD_BYTES) return fail(413, 'File is too large');

    const uploadResponse = await fetch(uploadUrl, {
      method: 'PUT',
      body: await file.arrayBuffer(),
      headers: { 'Content-Type': file.type || 'application/octet-stream' },
      // Never follow a redirect off the allow-listed host.
      redirect: 'error',
    });

    if (!uploadResponse.ok) {
      console.error(`Upload relay: storage answered ${uploadResponse.status}`);
      return fail(502, 'Upload failed');
    }

    return NextResponse.json(
      { success: true, message: 'File uploaded successfully', status: uploadResponse.status },
      { status: 200 },
    );
  } catch (error: any) {
    // Log the detail here; the caller only needs to know it failed.
    console.error('Upload relay error:', error?.message);
    return fail(500, 'Upload failed');
  }
}
