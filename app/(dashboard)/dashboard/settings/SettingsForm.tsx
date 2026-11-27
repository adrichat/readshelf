"use client"

import { useRef, useState } from "react"
import Link from "next/link"
import { Sparkles } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Textarea } from "@/components/ui/textarea"
import {
  SOCIAL_FIELDS,
  isValidSocialUrl,
  normalizeSocialUrl,
  isValidCustomLinkUrl,
  CUSTOM_LINK_TITLE_MAX,
  hostLabel,
} from "@/lib/social-links"

interface Props {
  isPremium: boolean
  initialData: {
    displayName: string
    bio: string
    image: string | null
    username: string
    email: string
    goodreads: string
    babelio: string
    instagram: string
    booknode: string
    youtube: string
    spotify: string
    customLinkTitle: string
    customLinkUrl: string
    customLinkThumbnail: boolean
    customLinkThumbnailUrl: string
  }
}

const STATIC_IMAGE_TYPES = ["image/jpeg", "image/png", "image/webp"]

function readAsDataURL(file: File) {
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(reader.result as string)
    reader.onerror = () => reject(reader.error)
    reader.readAsDataURL(file)
  })
}

// Recadre au centre en carré et compresse — l'avatar est stocké en base
async function resizeToSquareDataUrl(file: File, size = 256) {
  const bitmap = await createImageBitmap(file)
  const side = Math.min(bitmap.width, bitmap.height)
  const canvas = document.createElement("canvas")
  canvas.width = size
  canvas.height = size
  const ctx = canvas.getContext("2d")!
  ctx.drawImage(
    bitmap,
    (bitmap.width - side) / 2,
    (bitmap.height - side) / 2,
    side,
    side,
    0,
    0,
    size,
    size
  )
  bitmap.close()
  // Retombe automatiquement sur du PNG si le navigateur n'encode pas le WebP
  return canvas.toDataURL("image/webp", 0.85)
}

export function SettingsForm({ isPremium, initialData }: Props) {
  const [displayName, setDisplayName] = useState(initialData.displayName)
  const [bio, setBio] = useState(initialData.bio)
  const [image, setImage] = useState<string | null>(initialData.image)
  const [imageDirty, setImageDirty] = useState(false)
  const [avatarError, setAvatarError] = useState("")
  const fileRef = useRef<HTMLInputElement>(null)
  const [socials, setSocials] = useState({
    goodreads: initialData.goodreads,
    babelio: initialData.babelio,
    instagram: initialData.instagram,
    booknode: initialData.booknode,
    youtube: initialData.youtube,
    spotify: initialData.spotify,
  })
  const [socialErrors, setSocialErrors] = useState<Record<string, string>>({})
  const [customLinkTitle, setCustomLinkTitle] = useState(initialData.customLinkTitle)
  const [customLinkUrl, setCustomLinkUrl] = useState(initialData.customLinkUrl)
  const [customLinkError, setCustomLinkError] = useState("")
  const [thumbEnabled, setThumbEnabled] = useState(initialData.customLinkThumbnail)
  const [thumbUrl, setThumbUrl] = useState(initialData.customLinkThumbnailUrl)
  // URL du lien à laquelle correspond la vignette actuelle : évite de
  // redemander la même résolution, et de garder une vignette périmée quand
  // l'utilisateur change de destination.
  const [thumbResolvedFor, setThumbResolvedFor] = useState(
    initialData.customLinkThumbnailUrl ? initialData.customLinkUrl : ""
  )
  const [thumbLoading, setThumbLoading] = useState(false)
  const [saving, setSaving] = useState(false)
  const [saved, setSaved] = useState(false)
  const [error, setError] = useState("")

  async function handleAvatarFile(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0]
    // Permet de re-sélectionner le même fichier après une erreur
    e.target.value = ""
    if (!file) return
    setAvatarError("")
    try {
      if (file.type === "image/gif") {
        if (!isPremium) {
          setAvatarError("Les GIF animés sont réservés aux comptes Premium.")
          return
        }
        if (file.size > 3 * 1024 * 1024) {
          setAvatarError("GIF trop lourd : 3 Mo maximum.")
          return
        }
        // Pas de recadrage canvas : il ferait perdre l'animation
        setImage(await readAsDataURL(file))
      } else if (STATIC_IMAGE_TYPES.includes(file.type)) {
        if (file.size > 10 * 1024 * 1024) {
          setAvatarError("Image trop lourde : 10 Mo maximum.")
          return
        }
        setImage(await resizeToSquareDataUrl(file))
      } else {
        setAvatarError(
          isPremium
            ? "Format non supporté : JPG, PNG, WebP ou GIF."
            : "Format non supporté : JPG, PNG ou WebP."
        )
        return
      }
      setImageDirty(true)
    } catch {
      setAvatarError("Impossible de lire cette image.")
    }
  }

  // Demande au serveur la vignette de la destination (voir
  // /api/link-preview) : image Open Graph de la page, ou miniature de la vidéo
  // pour les plateformes reconnues. Chaîne vide = pas de vignette.
  async function fetchThumbnail(url: string): Promise<string> {
    setThumbLoading(true)
    try {
      const res = await fetch("/api/link-preview", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ url }),
      })
      if (!res.ok) return ""
      const data = await res.json()
      return typeof data?.thumbnailUrl === "string" ? data.thumbnailUrl : ""
    } catch {
      return ""
    } finally {
      setThumbLoading(false)
    }
  }

  // Résout la vignette si la destination a changé, et renvoie l'URL à
  // enregistrer (utilisée à la fois à la saisie et à la sauvegarde).
  async function syncThumbnail(rawUrl: string): Promise<string> {
    const url = normalizeSocialUrl(rawUrl)
    if (!url || !isValidCustomLinkUrl(url)) {
      setThumbUrl("")
      setThumbResolvedFor("")
      return ""
    }
    if (url === thumbResolvedFor) return thumbUrl
    const found = await fetchThumbnail(url)
    setThumbUrl(found)
    setThumbResolvedFor(url)
    return found
  }

  async function save() {
    setError("")

    // Normalise (ajoute https:// si absent) puis vérifie que chaque lien
    // pointe bien vers le bon domaine avant tout envoi au serveur
    const normalizedSocials = Object.fromEntries(
      SOCIAL_FIELDS.map((f) => [f.key, normalizeSocialUrl(socials[f.key])])
    ) as typeof socials

    const errors: Record<string, string> = {}
    for (const field of SOCIAL_FIELDS) {
      const value = normalizedSocials[field.key]
      if (value && !isValidSocialUrl(field.key, value)) {
        errors[field.key] = `Doit être un lien ${field.label} valide (${field.hosts[0]})`
      }
    }
    setSocialErrors(errors)

    // Lien libre : même logique — titre et URL vont ensemble, l'un sans l'autre n'a pas de sens
    const trimmedTitle = customLinkTitle.trim()
    const normalizedCustomUrl = normalizeSocialUrl(customLinkUrl)
    let customErr = ""
    if (normalizedCustomUrl && !isValidCustomLinkUrl(normalizedCustomUrl)) {
      customErr = "URL invalide."
    } else if (normalizedCustomUrl && !trimmedTitle) {
      customErr = "Ajoute un titre pour ce lien."
    } else if (!normalizedCustomUrl && trimmedTitle) {
      customErr = "Ajoute une URL pour ce lien."
    }
    setCustomLinkError(customErr)

    if (Object.keys(errors).length > 0 || customErr) {
      setError("Corrige les liens invalides avant de sauvegarder.")
      return
    }
    setSocials(normalizedSocials)
    setCustomLinkUrl(normalizedCustomUrl)

    setSaving(true)
    // Le champ a pu être modifié sans repasser par le `onBlur` (validation au
    // clavier puis clic direct sur Sauvegarder) : on resynchronise ici.
    const thumbnailUrl = normalizedCustomUrl && thumbEnabled ? await syncThumbnail(normalizedCustomUrl) : ""

    const res = await fetch("/api/user/profile", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        displayName,
        bio,
        socialLinks: {
          ...normalizedSocials,
          customLinkTitle: trimmedTitle,
          customLinkUrl: normalizedCustomUrl,
          customLinkThumbnail: thumbEnabled,
          customLinkThumbnailUrl: thumbnailUrl,
        },
        ...(imageDirty && { image }),
      }),
    })
    setSaving(false)
    if (res.ok) {
      setImageDirty(false)
      setSaved(true)
      setTimeout(() => setSaved(false), 2000)
    } else {
      let message = "Une erreur est survenue."
      try {
        const data = await res.json()
        if (data?.error === "PREMIUM_REQUIRED")
          message = "Les GIF animés sont réservés aux comptes Premium."
        else if (data?.error === "IMAGE_TOO_LARGE") message = "Image trop lourde."
        else if (data?.error === "INVALID_IMAGE") message = "Format d'image invalide."
        else if (data?.error === "INVALID_SOCIAL_LINK") message = "Un des liens sociaux est invalide."
        else if (data?.error === "INVALID_CUSTOM_LINK") message = "Le lien libre est invalide."
      } catch {
        // réponse sans corps JSON — on garde le message générique
      }
      setError(message)
    }
  }

  return (
    <div className="flex flex-col gap-8">
      {/* Identité */}
      <div className="flex flex-col gap-4">
        <h2 className="text-sm font-semibold text-gray-700 dark:text-gray-300 border-b border-gray-200 dark:border-white/8 pb-2">Identité</h2>

        <div>
          <Label className="text-sm text-gray-600 dark:text-gray-400 mb-2 block">Photo de profil</Label>
          <div className="flex items-center gap-4">
            {image ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={image}
                alt=""
                className="w-16 h-16 rounded-full object-cover border border-gray-200 dark:border-white/10 shrink-0"
              />
            ) : (
              <div className="w-16 h-16 rounded-full bg-amber-500/15 border border-amber-500/30 text-amber-700 dark:text-amber-300 flex items-center justify-center text-xl font-bold shrink-0">
                {(displayName || initialData.username || "?").charAt(0).toUpperCase()}
              </div>
            )}

            <div className="flex flex-col gap-2 min-w-0">
              <div className="flex gap-2 flex-wrap">
                <button
                  type="button"
                  onClick={() => fileRef.current?.click()}
                  className="px-4 py-1.5 rounded-lg text-xs font-medium border border-gray-200 dark:border-white/10 text-gray-700 dark:text-gray-300 hover:border-gray-300 dark:hover:border-white/25 hover:text-gray-900 dark:hover:text-white transition-colors"
                >
                  Changer la photo
                </button>
                {image && (
                  <button
                    type="button"
                    onClick={() => {
                      setImage(null)
                      setImageDirty(true)
                      setAvatarError("")
                    }}
                    className="px-4 py-1.5 rounded-lg text-xs font-medium border border-gray-200 dark:border-white/10 text-gray-500 hover:border-red-500/40 hover:text-red-500 dark:hover:text-red-400 transition-colors"
                  >
                    Retirer
                  </button>
                )}
              </div>
              <p className="text-xs text-gray-600 dark:text-gray-400">
                JPG, PNG ou WebP — recadrée en carré.
                {isPremium && <span className="text-amber-600 dark:text-amber-400"> GIF animé accepté ✦</span>}
              </p>
              {!isPremium && (
                <p className="text-xs text-gray-500 dark:text-gray-600 flex items-center gap-1.5 flex-wrap">
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-amber-500/15 text-amber-700 dark:text-amber-300 border border-amber-500/30">
                    <Sparkles className="w-3 h-3" />
                    Premium
                  </span>
                  GIF animé réservé aux comptes Premium —{" "}
                  <Link
                    href="/dashboard/premium"
                    className="text-amber-600 dark:text-amber-400 hover:text-amber-700 dark:hover:text-amber-300 transition-colors"
                  >
                    Débloquer →
                  </Link>
                </p>
              )}
            </div>
          </div>
          {avatarError && <p className="text-xs text-red-400 mt-2">{avatarError}</p>}
          <input
            ref={fileRef}
            type="file"
            accept={
              isPremium
                ? "image/jpeg,image/png,image/webp,image/gif"
                : "image/jpeg,image/png,image/webp"
            }
            onChange={handleAvatarFile}
            className="hidden"
          />
        </div>

        <div>
          <Label className="text-sm text-gray-600 dark:text-gray-400 mb-2 block">URL de ton profil</Label>
          <div className="flex items-center gap-1 bg-gray-100 dark:bg-white/5 border border-gray-200 dark:border-white/10 rounded-lg px-3 py-2 text-sm text-gray-500">
            readshelf.dev/<span className="text-gray-900 dark:text-white">{initialData.username}</span>
          </div>
        </div>

        <div>
          <Label className="text-sm text-gray-600 dark:text-gray-400 mb-2 block">Email</Label>
          <Input value={initialData.email} disabled className="bg-gray-100 dark:bg-white/5 border-gray-200 dark:border-white/10 text-gray-500" />
        </div>

        <div>
          <Label className="text-sm text-gray-600 dark:text-gray-400 mb-2 block">Nom affiché</Label>
          <Input
            value={displayName}
            onChange={(e) => setDisplayName(e.target.value)}
            placeholder="Ton prénom ou pseudo"
            className="bg-gray-100 dark:bg-white/5 border-gray-200 dark:border-white/10 text-gray-900 dark:text-white placeholder:text-gray-400 dark:placeholder:text-gray-600"
          />
        </div>

        <div>
          <Label className="text-sm text-gray-600 dark:text-gray-400 mb-2 block">Bio</Label>
          <Textarea
            value={bio}
            onChange={(e) => setBio(e.target.value)}
            placeholder="Quelques mots sur toi ou tes lectures…"
            rows={3}
            maxLength={200}
            className="bg-gray-100 dark:bg-white/5 border-gray-200 dark:border-white/10 text-gray-900 dark:text-white placeholder:text-gray-400 dark:placeholder:text-gray-600 resize-none"
          />
          <p className="text-xs text-gray-600 dark:text-gray-400 mt-1 text-right">{bio.length}/200</p>
        </div>
      </div>

      {/* Liens sociaux */}
      <div className="flex flex-col gap-4">
        <h2 className="text-sm font-semibold text-gray-700 dark:text-gray-300 border-b border-gray-200 dark:border-white/8 pb-2">Liens sociaux</h2>
        <p className="text-xs text-gray-600 dark:text-gray-400 -mt-2">Ces liens s&apos;affichent sur ta page publique.</p>

        {SOCIAL_FIELDS.map((field) => (
          <div key={field.key}>
            <Label className="text-sm text-gray-600 dark:text-gray-400 mb-2 block">{field.label}</Label>
            <Input
              value={socials[field.key]}
              onChange={(e) => {
                setSocials((prev) => ({ ...prev, [field.key]: e.target.value }))
                setSocialErrors((prev) => ({ ...prev, [field.key]: "" }))
              }}
              onBlur={(e) => {
                const value = normalizeSocialUrl(e.target.value)
                if (value && !isValidSocialUrl(field.key, value)) {
                  setSocialErrors((prev) => ({
                    ...prev,
                    [field.key]: `Doit être un lien ${field.label} valide (${field.hosts[0]})`,
                  }))
                }
              }}
              placeholder={field.placeholder}
              className="bg-gray-100 dark:bg-white/5 border-gray-200 dark:border-white/10 text-gray-900 dark:text-white placeholder:text-gray-400 dark:placeholder:text-gray-600 text-sm"
            />
            {socialErrors[field.key] && (
              <p className="text-xs text-red-400 mt-1">{socialErrors[field.key]}</p>
            )}
          </div>
        ))}

        <div>
          <Label className="text-sm text-gray-600 dark:text-gray-400 mb-2 block">Lien libre — titre</Label>
          <Input
            value={customLinkTitle}
            onChange={(e) => {
              setCustomLinkTitle(e.target.value.slice(0, CUSTOM_LINK_TITLE_MAX))
              setCustomLinkError("")
            }}
            placeholder="Mon site, ma chaîne Twitch…"
            maxLength={CUSTOM_LINK_TITLE_MAX}
            className="bg-gray-100 dark:bg-white/5 border-gray-200 dark:border-white/10 text-gray-900 dark:text-white placeholder:text-gray-400 dark:placeholder:text-gray-600 text-sm"
          />
          <p className="text-xs text-gray-600 dark:text-gray-400 mt-1 text-right">
            {customLinkTitle.length}/{CUSTOM_LINK_TITLE_MAX}
          </p>
        </div>

        <div>
          <Label className="text-sm text-gray-600 dark:text-gray-400 mb-2 block">Lien libre — URL</Label>
          <Input
            value={customLinkUrl}
            onChange={(e) => {
              setCustomLinkUrl(e.target.value)
              setCustomLinkError("")
            }}
            onBlur={(e) => {
              const value = normalizeSocialUrl(e.target.value)
              if (value && !isValidCustomLinkUrl(value)) {
                setCustomLinkError("URL invalide.")
                return
              }
              // Résolution dès la saisie : l'utilisateur voit la vignette
              // avant d'enregistrer, et sait donc à quoi ressemblera sa page.
              if (thumbEnabled) void syncThumbnail(value)
            }}
            placeholder="https://..."
            className="bg-gray-100 dark:bg-white/5 border-gray-200 dark:border-white/10 text-gray-900 dark:text-white placeholder:text-gray-400 dark:placeholder:text-gray-600 text-sm"
          />
          {customLinkError && <p className="text-xs text-red-400 mt-1">{customLinkError}</p>}
        </div>

        {/* Vignette du lien libre */}
        <div className="rounded-xl border border-gray-200 dark:border-white/10 bg-gray-50 dark:bg-white/[0.02] p-4">
          <div className="flex items-start justify-between gap-4">
            <div className="min-w-0">
              <p className="text-sm font-medium text-gray-800 dark:text-gray-200">Vignette d&apos;aperçu</p>
              <p className="text-xs text-gray-600 dark:text-gray-400 mt-0.5">
                Affiche une miniature de la destination à côté du titre — la vignette de la vidéo pour
                un lien YouTube, l&apos;image d&apos;aperçu du site sinon.
              </p>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={thumbEnabled}
              aria-label="Afficher une vignette d'aperçu pour le lien libre"
              onClick={() => {
                const next = !thumbEnabled
                setThumbEnabled(next)
                if (next) void syncThumbnail(customLinkUrl)
              }}
              className={`relative w-11 h-6 shrink-0 rounded-full transition-colors ${
                thumbEnabled ? "bg-amber-600" : "bg-gray-300 dark:bg-white/15"
              }`}
            >
              <span
                className={`absolute top-0.5 w-5 h-5 rounded-full bg-white shadow transition-[left] ${
                  thumbEnabled ? "left-[22px]" : "left-0.5"
                }`}
              />
            </button>
          </div>

          {thumbEnabled && (
            <div className="mt-4">
              {thumbLoading ? (
                <p className="text-xs text-gray-500">Recherche de la vignette…</p>
              ) : !customLinkUrl.trim() ? (
                <p className="text-xs text-gray-500">Ajoute une URL pour voir son aperçu.</p>
              ) : normalizeSocialUrl(customLinkUrl) !== thumbResolvedFor ? (
                <p className="text-xs text-gray-500">La vignette sera cherchée à l&apos;enregistrement.</p>
              ) : thumbUrl ? (
                // Aperçu fidèle à la carte de la page publique
                <div className="flex items-center gap-3 rounded-xl border border-gray-200 dark:border-white/10 bg-white dark:bg-white/5 p-2.5">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={thumbUrl}
                    alt=""
                    className="w-20 h-[45px] rounded-lg object-cover bg-gray-100 dark:bg-white/10 shrink-0"
                    referrerPolicy="no-referrer"
                  />
                  <div className="min-w-0">
                    <p className="text-sm font-medium truncate text-gray-900 dark:text-white">
                      {customLinkTitle.trim() || "Titre du lien"}
                    </p>
                    <p className="text-xs text-gray-500 truncate">{hostLabel(customLinkUrl)}</p>
                  </div>
                </div>
              ) : (
                <p className="text-xs text-gray-500">
                  Ce site ne propose pas d&apos;image d&apos;aperçu — le lien s&apos;affichera avec son icône.
                </p>
              )}
            </div>
          )}
        </div>
      </div>

      {error && <p className="text-sm text-red-600 dark:text-red-400">{error}</p>}

      <Button
        onClick={save}
        disabled={saving}
        className="self-start bg-amber-600 hover:bg-amber-700 text-white px-8"
      >
        {saved ? "Sauvegardé ✓" : saving ? "Sauvegarde…" : "Sauvegarder"}
      </Button>
    </div>
  )
}
