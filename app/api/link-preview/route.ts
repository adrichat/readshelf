import { NextRequest, NextResponse } from "next/server"
import { z } from "zod"
import { requireAuth } from "@/lib/require-auth"
import { rateLimit } from "@/lib/rate-limit"
import { parseJsonBody } from "@/lib/api/parse-body"
import { isValidCustomLinkUrl, normalizeSocialUrl } from "@/lib/social-links"
import { resolveLinkThumbnail } from "@/lib/link-thumbnail"

// Résout la vignette d'un lien libre pour l'aperçu du dashboard. Chaque appel
// peut déclencher une requête sortante : réservé aux comptes connectés et
// plafonné, pour que la route ne serve pas de scanner par procuration.
const LIMIT = 20
const WINDOW_MS = 60_000

const BodySchema = z.object({
  url: z.string().max(2048),
})

export async function POST(req: NextRequest) {
  const { session, error: authError } = await requireAuth()
  if (authError) return authError

  if (!rateLimit(`link-preview:${session.user.id}`, LIMIT, WINDOW_MS)) {
    return NextResponse.json({ error: "rate_limited" }, { status: 429 })
  }

  const { data, error } = await parseJsonBody(req, BodySchema)
  if (error) return error

  const url = normalizeSocialUrl(data.url)
  if (!url || !isValidCustomLinkUrl(url)) {
    return NextResponse.json({ error: "INVALID_CUSTOM_LINK" }, { status: 400 })
  }

  const thumbnailUrl = await resolveLinkThumbnail(url)

  // 200 avec thumbnailUrl: null — « pas de vignette » est une réponse valide,
  // pas une erreur : le lien reste utilisable avec son icône.
  return NextResponse.json({ thumbnailUrl })
}
