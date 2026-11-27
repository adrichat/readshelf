"use client"

import { useState } from "react"
import type { ProfileChip } from "@/lib/profile-colors"
import { CustomLinkIcon } from "./SocialIcon"

interface Props {
  href: string
  title: string
  host: string
  /** URL résolue à l'enregistrement (lib/link-thumbnail.ts), null si l'option est coupée */
  thumbnailUrl: string | null
  /** Surface opaque partagée avec les autres liens du profil (contraste garanti) */
  chip: ProfileChip
}

// Le lien libre du profil : carte avec vignette de la destination quand il y en
// a une, pastille titrée sinon. Composant client pour une seule raison — une
// vignette qui ne charge pas (hotlink bloqué, image supprimée depuis) doit
// retomber sur la pastille au lieu de laisser un cadre vide.
export function CustomLinkCard({ href, title, host, thumbnailUrl, chip }: Props) {
  const [thumbFailed, setThumbFailed] = useState(false)
  const showThumb = !!thumbnailUrl && !thumbFailed

  const sharedStyle = {
    borderColor: chip.border,
    color: chip.foreground,
    backgroundColor: chip.background,
    boxShadow: chip.shadow,
  }

  if (!showThumb) {
    return (
      <a
        href={href}
        target="_blank"
        rel="noopener noreferrer"
        className="flex items-center gap-2 h-11 sm:h-12 px-4 sm:px-5 rounded-full border transition-all hover:scale-105 text-sm font-medium max-w-full"
        style={sharedStyle}
        title={title}
      >
        <CustomLinkIcon className="w-5 h-5 sm:w-[22px] sm:h-[22px] shrink-0" />
        <span className="truncate">{title}</span>
      </a>
    )
  }

  return (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      className="group flex items-center gap-3 w-full max-w-xs p-2 rounded-2xl border transition-all hover:scale-[1.02]"
      style={sharedStyle}
      title={title}
    >
      {/* Vignette servie par l'hôte d'origine (i.ytimg.com, CDN du site…) :
          pas de passage par next/image, dont les remotePatterns ne peuvent pas
          lister tous les domaines possibles d'un lien libre. */}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={thumbnailUrl}
        alt=""
        width={96}
        height={54}
        loading="lazy"
        decoding="async"
        referrerPolicy="no-referrer"
        onError={() => setThumbFailed(true)}
        className="w-24 h-[54px] rounded-xl object-cover shrink-0"
        style={{ backgroundColor: chip.border }}
      />
      <span className="min-w-0 flex-1 text-left">
        <span className="block text-sm font-semibold truncate">{title}</span>
        {host && (
          <span className="block text-xs truncate opacity-70">
            {host}
          </span>
        )}
      </span>
      <CustomLinkIcon className="w-4 h-4 mr-1.5 shrink-0 opacity-50 transition-opacity group-hover:opacity-90" />
    </a>
  )
}
