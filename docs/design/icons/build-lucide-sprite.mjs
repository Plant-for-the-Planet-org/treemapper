// Builds docs/design/icons/lucide-sprite.svg from the lucide icons the web app imports.
// Run from the repo root: node docs/design/icons/build-lucide-sprite.mjs
// Needs node_modules (lucide-react) installed.
import { readFileSync, writeFileSync, readdirSync, existsSync } from "node:fs"
import { join } from "node:path"
const names = process.argv.slice(2)
const root = process.env.LUCIDE_DIR || "node_modules/lucide-react/dist/esm/icons"
const files = new Set(readdirSync(root))
const kebab = (n) => n.replace(/Icon$/, "").replace(/([a-z0-9])([A-Z])/g, "$1-$2").replace(/([A-Za-z])([0-9])/g, "$1-$2").toLowerCase()
const alias = { "bar-chart-2": "chart-no-axes-column", "edit-2": "pen", "check-square": "square-check-big", "alert-circle": "circle-alert", "alert-triangle": "triangle-alert", "check-circle": "circle-check-big", "check-circle-2": "circle-check", "x-circle": "circle-x", "loader-2": "loader-circle", "grid-2x2": "grid-2x2", "image": "image" }
let out = "<svg xmlns=\"http://www.w3.org/2000/svg\" style=\"display:none\">\n"
const missing = []
for (const n of names) {
  let k = kebab(n).replace("grid-2x-2", "grid-2x2")
  let f = k + ".mjs"
  if (!files.has(f) && alias[k]) f = alias[k] + ".mjs"
  if (!files.has(f)) { missing.push(n); continue }
  let src = readFileSync(join(root, f), "utf8")
  let m = src.match(/const __iconNode = (\[[\s\S]*?\]);\n/)
  const re = src.match(/from '\.\/([a-z0-9-]+\.mjs)'/)
  if (!m && re) { src = readFileSync(join(root, re[1]), "utf8"); m = src.match(/const __iconNode = (\[[\s\S]*?\]);\n/) }
  if (!m) { missing.push(n); continue }
  const nodes = eval(m[1])
  const inner = nodes.map(([tag, attrs]) => "<" + tag + " " + Object.entries(attrs).filter(([a]) => a !== "key").map(([a, v]) => a + "=\"" + v + "\"").join(" ") + "/>").join("")
  out += "<symbol id=\"lu-" + k + "\" viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"2\" stroke-linecap=\"round\" stroke-linejoin=\"round\">" + inner + "</symbol>\n"
}
out += "</svg>\n"
writeFileSync("docs/design/icons/lucide-sprite.svg", out)
console.log("icons:", names.length - missing.length, "missing:", missing.join(" ") || "none")
