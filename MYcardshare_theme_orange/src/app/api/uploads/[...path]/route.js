import { NextResponse } from "next/server";
import fs from "fs";
import path from "path";

export const runtime = "nodejs";

export async function GET(request, { params }) {
  const { path: filePathArray } = await params;
  
  if (!filePathArray || filePathArray.length === 0) {
    return new NextResponse("Not Found", { status: 404 });
  }

  // Prevent directory traversal attacks
  const safePath = path.normalize(path.join(...filePathArray)).replace(/^(\.\.(\/|\\|$))+/, '');
  const fullPath = path.join(process.cwd(), "public", "uploads", safePath);

  if (!fs.existsSync(fullPath)) {
    // When running locally against shared production Firestore/MongoDB data,
    // relative `/api/uploads/...` files uploaded on production may not exist on
    // local disk — fall back to fetching from NEXT_PUBLIC_BASE_URL if remote.
    const remoteOrigin = (process.env.NEXT_PUBLIC_BASE_URL || "https://www.mycardshare.com").replace(/\/+$/, "");
    try {
      const remoteHost = new URL(remoteOrigin).hostname.replace(/^www\./, "").toLowerCase();
      const reqHost = (request.headers.get("host") || "").split(":")[0].replace(/^www\./, "").toLowerCase();
      if (remoteHost && reqHost !== remoteHost) {
        const remotePath = filePathArray.map(encodeURIComponent).join("/");
        const remoteRes = await fetch(`${remoteOrigin}/api/uploads/${remotePath}`);
        if (remoteRes.ok) {
          const buf = Buffer.from(await remoteRes.arrayBuffer());
          return new NextResponse(buf, {
            headers: {
              "Content-Type": remoteRes.headers.get("content-type") || "application/octet-stream",
              "Cache-Control": "public, max-age=86400",
              "Access-Control-Allow-Origin": "*",
            },
          });
        }
      }
    } catch {
      // Fall through to 404
    }
    return new NextResponse("Not Found", { status: 404 });
  }

  const ext = path.extname(fullPath).toLowerCase();
  let contentType = "application/octet-stream";
  if (ext === ".jpg" || ext === ".jpeg") contentType = "image/jpeg";
  else if (ext === ".png") contentType = "image/png";
  else if (ext === ".gif") contentType = "image/gif";
  else if (ext === ".webp") contentType = "image/webp";
  else if (ext === ".svg") contentType = "image/svg+xml";
  else if (ext === ".pdf") contentType = "application/pdf";
  else if (ext === ".doc") contentType = "application/msword";
  else if (ext === ".docx") contentType = "application/vnd.openxmlformats-officedocument.wordprocessingml.document";

  try {
    const fileBuffer = await fs.promises.readFile(fullPath);
    
    return new NextResponse(fileBuffer, {
      headers: {
        "Content-Type": contentType,
        "Cache-Control": "public, max-age=86400, immutable",
        "Access-Control-Allow-Origin": "*",
        "Access-Control-Allow-Methods": "GET, HEAD, OPTIONS",
        "Access-Control-Allow-Headers": "*",
      },
    });
  } catch (err) {
    return new NextResponse("Error reading file", { 
      status: 500,
      headers: { "Access-Control-Allow-Origin": "*" }
    });
  }
}
