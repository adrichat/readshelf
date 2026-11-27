import { lookup } from "node:dns/promises"
import { isIP } from "node:net"

// Résolution de la vignette d'un lien libre : « sur quoi ça va envoyer ».
//
// Deux chemins, dans cet ordre :
//  1. les plateformes dont l'URL de vignette se déduit de l'URL elle-même
//     (YouTube, Dailymotion) — aucune requête réseau, donc instantané et
//     insensible à une page qui bloque les robots ;
//  2. sinon, on va lire les balises Open Graph de la page (c'est ce que font
//     Discord, iMessage ou Slack pour leurs aperçus).
//
// ⚠️ Module serveur uniquement (il importe node:dns) : ne jamais l'importer
// depuis un composant client. La page publique n'appelle rien d'ici — elle lit
// l'URL déjà résolue et stockée dans `socialLinks`.

const YOUTUBE_HOSTS = ["youtube.com", "youtu.be", "youtube-nocookie.com"]
const YOUTUBE_ID_RE = /^[A-Za-z0-9_-]{11}$/
const DAILYMOTION_ID_RE = /^[a-zA-Z0-9]{5,20}$/

function hostOf(url: URL): string {
  return url.hostname.toLowerCase().replace(/^www\./, "")
}

function matchesHost(host: string, domains: string[]): boolean {
  return domains.some((d) => host === d || host.endsWith(`.${d}`))
}

/**
 * Vignette déductible de l'URL seule, sans requête réseau.
 * Renvoie null si la plateforme n'est pas reconnue.
 */
export function providerThumbnail(rawUrl: string): string | null {
  let url: URL
  try {
    url = new URL(rawUrl)
  } catch {
    return null
  }

  const host = hostOf(url)
  const segments = url.pathname.split("/").filter(Boolean)

  if (matchesHost(host, YOUTUBE_HOSTS)) {
    // youtu.be/<id> — le chemin ne porte que l'identifiant
    let id: string | null = host === "youtu.be" ? (segments[0] ?? null) : null
    // youtube.com/watch?v=<id>
    if (!id && segments[0] === "watch") id = url.searchParams.get("v")
    // /shorts/<id>, /live/<id>, /embed/<id>, /v/<id>
    if (!id && ["shorts", "live", "embed", "v"].includes(segments[0] ?? "")) id = segments[1] ?? null
    if (id && YOUTUBE_ID_RE.test(id)) {
      // hqdefault existe pour toutes les vidéos, contrairement à maxresdefault
      return `https://i.ytimg.com/vi/${id}/hqdefault.jpg`
    }
    // Lien de chaîne (@handle, /c/..., /channel/...) : pas de vignette
    // déductible, on laissera Open Graph répondre.
    return null
  }

  if (matchesHost(host, ["dailymotion.com", "dai.ly"])) {
    const id = host === "dai.ly" ? segments[0] : segments[0] === "video" ? segments[1] : null
    if (id && DAILYMOTION_ID_RE.test(id)) {
      return `https://www.dailymotion.com/thumbnail/video/${id}`
    }
    return null
  }

  return null
}

// ─── Garde-fous SSRF ─────────────────────────────────────────────────────────
// L'URL vient d'un utilisateur : sans contrôle, elle ferait de notre serveur un
// relai vers le réseau interne (métadonnées cloud, services en localhost…).

function ipv4IsPublic(ip: string): boolean {
  const [a, b] = ip.split(".").map(Number)
  if (a === 0 || a === 10 || a === 127) return false
  if (a === 169 && b === 254) return false // link-local (métadonnées cloud)
  if (a === 172 && b >= 16 && b <= 31) return false
  if (a === 192 && b === 168) return false
  if (a === 100 && b >= 64 && b <= 127) return false // CGNAT
  if (a >= 224) return false // multicast + réservé
  return true
}

/** false pour toute adresse qui n'est pas routable sur l'internet public */
export function isPublicAddress(ip: string): boolean {
  if (isIP(ip) === 4) return ipv4IsPublic(ip)

  const v6 = ip.toLowerCase()
  // Adresse IPv4 encapsulée (::ffff:10.0.0.1)
  const mapped = v6.match(/^::ffff:(\d+\.\d+\.\d+\.\d+)$/)
  if (mapped) return ipv4IsPublic(mapped[1])
  if (v6 === "::" || v6 === "::1") return false
  if (/^f[cd]/.test(v6)) return false // fc00::/7 — unique local
  if (/^fe[89ab]/.test(v6)) return false // fe80::/10 — link-local
  return true
}

async function isSafeUrl(url: URL): Promise<boolean> {
  if (url.protocol !== "https:" && url.protocol !== "http:") return false
  // Un port exotique ne sert qu'à sonder des services internes
  if (url.port && url.port !== "80" && url.port !== "443") return false
  if (url.username || url.password) return false

  const host = url.hostname.replace(/^\[|\]$/g, "")
  if (isIP(host)) return isPublicAddress(host)

  try {
    const addresses = await lookup(host, { all: true })
    return addresses.length > 0 && addresses.every((a) => isPublicAddress(a.address))
  } catch {
    return false
  }
}

// ─── Lecture des balises Open Graph ──────────────────────────────────────────

const FETCH_TIMEOUT_MS = 4000
const MAX_HTML_BYTES = 128 * 1024
const MAX_REDIRECTS = 3

// Un User-Agent de navigateur : beaucoup de sites ne servent les balises
// Open Graph qu'aux clients qu'ils reconnaissent. Aucune donnée de
// l'utilisateur n'y figure.
const FETCH_HEADERS = {
  "User-Agent": "Mozilla/5.0 (compatible; ReadShelfBot/1.0; +https://readshelf.dev)",
  Accept: "text/html,application/xhtml+xml",
  "Accept-Language": "fr,en;q=0.8",
}

const ENTITIES: Record<string, string> = {
  amp: "&",
  quot: '"',
  apos: "'",
  lt: "<",
  gt: ">",
  "#39": "'",
  "#x27": "'",
  "#x2F": "/",
}

function decodeEntities(value: string): string {
  return value.replace(/&(#x?[0-9a-fA-F]+|[a-zA-Z]+);/g, (full, name: string) => {
    const direct = ENTITIES[name] ?? ENTITIES[name.toLowerCase()]
    if (direct) return direct
    const num = name.match(/^#(x?)([0-9a-fA-F]+)$/)
    if (num) {
      const code = parseInt(num[2], num[1] ? 16 : 10)
      if (Number.isFinite(code) && code > 0 && code < 0x10ffff) return String.fromCodePoint(code)
    }
    return full
  })
}

function attr(tag: string, name: string): string | null {
  const m =
    tag.match(new RegExp(`${name}\\s*=\\s*"([^"]*)"`, "i")) ??
    tag.match(new RegExp(`${name}\\s*=\\s*'([^']*)'`, "i"))
  return m ? decodeEntities(m[1].trim()) : null
}

/**
 * Extrait l'image d'aperçu déclarée par une page HTML, par ordre de
 * préférence : og:image, puis twitter:image, puis <link rel="image_src">.
 * Les URL relatives sont résolues contre l'URL de la page.
 */
export function extractImageFromHtml(html: string, pageUrl: string): string | null {
  const candidates = new Map<string, string>()

  for (const tag of html.match(/<meta\b[^>]*>/gi) ?? []) {
    const key = (attr(tag, "property") ?? attr(tag, "name"))?.toLowerCase()
    if (!key) continue
    if (!["og:image", "og:image:url", "og:image:secure_url", "twitter:image", "twitter:image:src"].includes(key)) {
      continue
    }
    const content = attr(tag, "content")
    if (content && !candidates.has(key)) candidates.set(key, content)
  }

  for (const tag of html.match(/<link\b[^>]*>/gi) ?? []) {
    if (attr(tag, "rel")?.toLowerCase() === "image_src") {
      const href = attr(tag, "href")
      if (href && !candidates.has("image_src")) candidates.set("image_src", href)
    }
  }

  const order = [
    "og:image:secure_url",
    "og:image",
    "og:image:url",
    "twitter:image",
    "twitter:image:src",
    "image_src",
  ]

  for (const key of order) {
    const raw = candidates.get(key)
    if (!raw) continue
    try {
      const resolved = new URL(raw, pageUrl)
      if (resolved.protocol === "https:" || resolved.protocol === "http:") return resolved.toString()
    } catch {
      // candidat inexploitable, on passe au suivant
    }
  }

  return null
}

// Lit le début de la réponse seulement : les balises <meta> vivent dans le
// <head>, inutile de télécharger des pages de plusieurs Mo.
async function readHtmlHead(res: Response): Promise<string> {
  const reader = res.body?.getReader()
  if (!reader) return ""

  const decoder = new TextDecoder("utf-8", { fatal: false })
  let html = ""
  let bytes = 0
  try {
    for (;;) {
      const { done, value } = await reader.read()
      if (done) break
      bytes += value.byteLength
      html += decoder.decode(value, { stream: true })
      // Tout ce qui nous intéresse est avant </head>
      if (bytes >= MAX_HTML_BYTES || /<\/head>/i.test(html)) break
    }
  } finally {
    await reader.cancel().catch(() => {})
  }
  return html
}

async function fetchOpenGraphImage(rawUrl: string): Promise<string | null> {
  let current: URL
  try {
    current = new URL(rawUrl)
  } catch {
    return null
  }

  // Redirections suivies à la main : une 302 vers http://169.254.169.254
  // contournerait sinon le contrôle fait sur l'URL de départ.
  for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
    if (!(await isSafeUrl(current))) return null

    let res: Response
    try {
      res = await fetch(current, {
        headers: FETCH_HEADERS,
        redirect: "manual",
        signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
      })
    } catch {
      return null
    }

    if (res.status >= 300 && res.status < 400) {
      const location = res.headers.get("location")
      await res.body?.cancel().catch(() => {})
      if (!location) return null
      try {
        current = new URL(location, current)
      } catch {
        return null
      }
      continue
    }

    if (!res.ok) {
      await res.body?.cancel().catch(() => {})
      return null
    }

    const type = res.headers.get("content-type") ?? ""
    // L'URL pointe directement sur une image : c'est déjà la vignette
    if (type.startsWith("image/")) {
      await res.body?.cancel().catch(() => {})
      return current.toString()
    }
    if (type && !/text\/html|application\/xhtml/i.test(type)) {
      await res.body?.cancel().catch(() => {})
      return null
    }

    const html = await readHtmlHead(res)
    return extractImageFromHtml(html, current.toString())
  }

  return null
}

/**
 * URL de la vignette à afficher pour un lien libre, ou null si la destination
 * n'en expose aucune. Ne lance jamais : un échec = pas de vignette.
 */
export async function resolveLinkThumbnail(rawUrl: string): Promise<string | null> {
  const fromProvider = providerThumbnail(rawUrl)
  if (fromProvider) return fromProvider

  const fromPage = await fetchOpenGraphImage(rawUrl)
  if (!fromPage) return null

  // L'URL trouvée dans la page est servie telle quelle au navigateur du
  // visiteur : on refuse celle qui pointe vers un hôte non routable (un
  // og:image en http://localhost/... n'afficherait rien et sonderait sa machine).
  try {
    const parsed = new URL(fromPage)
    const host = parsed.hostname.replace(/^\[|\]$/g, "")
    if (isIP(host) && !isPublicAddress(host)) return null
    if (host === "localhost" || host.endsWith(".localhost")) return null
  } catch {
    return null
  }

  return fromPage
}
