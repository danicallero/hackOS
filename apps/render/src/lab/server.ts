import { readFile } from "node:fs/promises";
import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import type { AddressInfo } from "node:net";
import { extname } from "node:path";
import { type RenderOptions, RenderRequestError, type RequestParts } from "../render.js";
import { TEMPLATES } from "../templates/index.js";
import { describeCatalog } from "./describe.js";
import { checkCaller, HttpError, pathOf, readBody, sendJson } from "./http.js";
import { LabImages } from "./images.js";
import { LabPreviews } from "./previews.js";

export interface LabOptions extends Pick<RenderOptions, "brand" | "brandRoots"> {
  /** 0 takes any free port. */
  port: number;
}

export interface Lab {
  url: string;
  close(): Promise<void>;
}

/** Why there is no preview, and the parts of the request it is about. */
export interface LabProblem {
  message: string;
  parts: RequestParts;
}

const MEGABYTE = 1024 * 1024;
const MAX_IMAGE_BYTES = 25 * MEGABYTE;

const TYPES: Readonly<Record<string, string>> = {
  ".css": "text/css; charset=utf-8",
  ".html": "text/html; charset=utf-8",
  ".jpg": "image/jpeg",
  ".js": "text/javascript; charset=utf-8",
  ".png": "image/png",
  ".svg": "image/svg+xml",
  ".webp": "image/webp",
  ".woff2": "font/woff2",
};

const PAGE_FILES: ReadonlyMap<string, string> = new Map([
  ["/", "index.html"],
  ...["lab.css", "lab.js", "form.js", "stage.js"].map((name) => [`/${name}`, name] as const),
]);

const policy = (...rules: string[]) =>
  ["default-src 'none'", "base-uri 'none'", "form-action 'none'", ...rules].join("; ");

const PAGE_POLICY = policy(
  "script-src 'self'",
  "style-src 'self'",
  "connect-src 'self'",
  "frame-src 'self'",
  "img-src data:",
  "frame-ancestors 'none'",
);

/**
 * A composition draws its own files and nothing else: no scripts, no network. It keeps the
 * lab's origin so the page can hold its animations at one moment, which is safe only while
 * scripts stay off.
 */
const PREVIEW_POLICY = policy(
  "style-src 'unsafe-inline'",
  "img-src 'self' data:",
  "font-src 'self'",
  "frame-ancestors 'self'",
  "sandbox allow-same-origin",
);

/** #1420: the template lab, a page for whoever designs or fills in templates on this computer. */
export async function startLab({ port, ...brand }: LabOptions): Promise<Lab> {
  const images = await LabImages.open();
  const previews = new LabPreviews(brand, images);

  async function post(path: string, request: IncomingMessage) {
    if (path === "/api/images") {
      return { id: await images.add(await readBody(request, MAX_IMAGE_BYTES)) };
    }
    if (path !== "/api/preview") throw new HttpError(404, "Not found");
    const id = await previews.add((await readBody(request, MEGABYTE)).toString());
    return { url: `/preview/${id}/` };
  }

  async function get(path: string, response: ServerResponse) {
    if (path === "/api/catalog") {
      sendJson(response, 200, describeCatalog(TEMPLATES.values()));
      return;
    }
    const pageFile = PAGE_FILES.get(path);
    if (pageFile) {
      response.setHeader("Content-Security-Policy", PAGE_POLICY);
      const file = await readFile(new URL(`./page/${pageFile}`, import.meta.url));
      send(response, extname(pageFile), file);
      return;
    }
    const [, id = "", name = ""] = /^\/preview\/([^/]+)\/(.*)$/.exec(path) ?? [];
    const preview = previews.get(id);
    // Looked up among the names this composition links, never joined to a folder.
    const file = preview?.files.get(name);
    response.setHeader("Content-Security-Policy", PREVIEW_POLICY);
    if (preview && name === "") send(response, ".html", preview.html);
    else if (file) send(response, extname(name), await readFile(file));
    else throw new HttpError(404, "Not found");
  }

  async function answer(request: IncomingMessage, response: ServerResponse) {
    response.setHeader("X-Content-Type-Options", "nosniff");
    response.setHeader("Cache-Control", "no-store");
    response.setHeader("Referrer-Policy", "no-referrer");
    checkCaller(request);
    const path = pathOf(request);
    if (request.method === "GET") await get(path, response);
    else if (request.method === "POST") sendJson(response, 200, await post(path, request));
    else throw new HttpError(405, "Method not allowed");
  }

  const server = createServer((request, response) => {
    answer(request, response).catch((error: unknown) => {
      const status = error instanceof HttpError ? error.status : 422;
      sendJson(response, status, {
        message: error instanceof Error ? error.message : String(error),
        parts: error instanceof RenderRequestError ? error.parts : {},
      } satisfies LabProblem);
    });
  });

  try {
    await new Promise<void>((resolve, reject) => {
      server.once("error", reject);
      server.listen(port, "127.0.0.1", resolve);
    });
  } catch (error) {
    await images.close();
    throw error;
  }

  return {
    url: `http://127.0.0.1:${(server.address() as AddressInfo).port}/`,
    async close() {
      const closed = new Promise((resolve) => server.close(resolve));
      server.closeAllConnections();
      await closed;
      await images.close();
    },
  };
}

function send(response: ServerResponse, extension: string, body: string | Buffer) {
  response.writeHead(200, { "Content-Type": TYPES[extension] ?? "application/octet-stream" });
  response.end(body);
}
