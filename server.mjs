import { createReadStream, existsSync, statSync } from "node:fs"
import { createServer } from "node:http"
import { extname, join, normalize } from "node:path"
import { fileURLToPath } from "node:url"

const root = fileURLToPath(new URL(".", import.meta.url))
const port = Number(process.env.PORT || 4173)

const contentTypes = {
    ".css": "text/css; charset=utf-8",
    ".html": "text/html; charset=utf-8",
    ".js": "text/javascript; charset=utf-8",
    ".json": "application/json; charset=utf-8",
    ".mjs": "text/javascript; charset=utf-8",
    ".svg": "image/svg+xml",
}

function resolveRequest(pathname) {
    const decoded = decodeURIComponent(pathname).replace(/^\/+/, "")
    const safePath = normalize(decoded).replace(/^(\.\.(\/|\\|$))+/, "")
    const direct = join(root, safePath)

    if (existsSync(direct) && statSync(direct).isFile()) return direct

    const directoryIndex = join(direct, "index.html")
    if (existsSync(directoryIndex)) return directoryIndex

    return join(root, "404.html")
}

createServer((request, response) => {
    const url = new URL(request.url || "/", `http://${request.headers.host}`)
    const file = resolveRequest(url.pathname)
    const isNotFound = file.endsWith("404.html")

    response.writeHead(isNotFound ? 404 : 200, {
        "Content-Type": contentTypes[extname(file)] || "application/octet-stream",
        "Cache-Control": "no-cache",
    })
    createReadStream(file).pipe(response)
}).listen(port, () => {
    console.log(`Framer snapshot: http://localhost:${port}`)
})
