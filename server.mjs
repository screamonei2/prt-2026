import { createReadStream, existsSync, statSync } from "node:fs"
import { createServer } from "node:http"
import { extname, join, normalize, relative } from "node:path"
import { fileURLToPath } from "node:url"
import { createGzip } from "node:zlib"

const root = fileURLToPath(new URL(".", import.meta.url))
const port = Number(process.env.PORT || 4173)

const contentTypes = {
    ".css": "text/css; charset=utf-8",
    ".html": "text/html; charset=utf-8",
    ".jpg": "image/jpeg",
    ".jpeg": "image/jpeg",
    ".js": "text/javascript; charset=utf-8",
    ".json": "application/json; charset=utf-8",
    ".mjs": "text/javascript; charset=utf-8",
    ".png": "image/png",
    ".svg": "image/svg+xml",
    ".txt": "text/plain; charset=utf-8",
    ".webp": "image/webp",
    ".woff2": "font/woff2",
    ".xml": "application/xml; charset=utf-8",
}

function resolveRequest(pathname) {
    const decoded = decodeURIComponent(pathname).replace(/^\/+/, "")
    const safePath = normalize(decoded).replace(/^(\.\.(\/|\\|$))+/, "")
    const direct = join(root, safePath)

    if (relative(root, direct).startsWith("..")) return null

    if (existsSync(direct) && statSync(direct).isFile()) return direct

    const directoryIndex = join(direct, "index.html")
    if (existsSync(directoryIndex)) return directoryIndex

    return join(root, "404.html")
}

createServer((request, response) => {
    if (request.method !== "GET" && request.method !== "HEAD") {
        response.writeHead(405, { Allow: "GET, HEAD" })
        response.end()
        return
    }

    let file
    try {
        const url = new URL(request.url || "/", `http://${request.headers.host}`)
        file = resolveRequest(url.pathname)
    } catch {
        response.writeHead(400, { "Content-Type": "text/plain; charset=utf-8" })
        response.end("Bad request")
        return
    }

    if (!file) {
        response.writeHead(403, { "Content-Type": "text/plain; charset=utf-8" })
        response.end("Forbidden")
        return
    }

    const isNotFound = file.endsWith("404.html")
    const contentType = contentTypes[extname(file)] || "application/octet-stream"
    const compressible = /^(text\/|application\/(javascript|json|xml))/.test(
        contentType
    )
    const gzip = compressible && /\bgzip\b/.test(request.headers["accept-encoding"] || "")

    const headers = {
        "Content-Type": contentType,
        "Cache-Control": file.endsWith(".html")
            ? "public, max-age=0, must-revalidate"
            : "public, max-age=3600",
        Vary: "Accept-Encoding",
        "X-Content-Type-Options": "nosniff",
        "Referrer-Policy": "strict-origin-when-cross-origin",
    }
    if (gzip) headers["Content-Encoding"] = "gzip"

    response.writeHead(isNotFound ? 404 : 200, headers)

    if (request.method === "HEAD") {
        response.end()
        return
    }

    const stream = createReadStream(file)
    if (gzip) stream.pipe(createGzip()).pipe(response)
    else stream.pipe(response)
}).listen(port, () => {
    console.log(`Nei Santos portfolio: http://localhost:${port}`)
})
