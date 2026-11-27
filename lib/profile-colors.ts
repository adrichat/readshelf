// Lisibilité des textes de la page publique quelle que soit la personnalisation :
// le fond et la couleur d'accent sont choisis librement par l'utilisateur, les
// couleurs de texte sont donc dérivées de leur luminance plutôt que codées en dur.

export interface ProfileFg {
  /** Titres et textes principaux — hex 6 chiffres, suffixable en hex8 */
  heading: string
  /** Texte courant (bio, titres de livres) */
  body: string
  /** Texte secondaire (labels, auteurs) */
  muted: string
  /** Texte discret (footer, placeholders) */
  faint: string
  /** true si le fond est clair (texte sombre) */
  light: boolean
}

function hexToRgb(hex: string): [number, number, number] | null {
  const m = hex.trim().match(/^#?([0-9a-fA-F]{6})$/)
  if (!m) return null
  const n = parseInt(m[1], 16)
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255]
}

/** Luminance relative WCAG (0 = noir, 1 = blanc) ; fallback sombre si invalide */
export function luminance(hex: string): number {
  const rgb = hexToRgb(hex)
  if (!rgb) return 0.05
  const [r, g, b] = rgb.map((v) => {
    const c = v / 255
    return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4)
  })
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}

export function contrastRatio(lum1: number, lum2: number): number {
  const [hi, lo] = lum1 >= lum2 ? [lum1, lum2] : [lum2, lum1]
  return (hi + 0.05) / (lo + 0.05)
}

/**
 * Luminance représentative d'un fond COLOR ou GRADIENT, pour choisir une seule
 * couleur de texte lisible sur toute la page. On utilise la première couleur
 * trouvée (le haut du dégradé — nos dégradés vont de `from` en haut à `to` en
 * bas via `linear-gradient(160deg, ...)`) plutôt qu'une moyenne : le contenu
 * (nom, stats, titres) est affiché en haut de page, donc c'est cette couleur-là
 * qui détermine la lisibilité — une moyenne peut masquer un haut très sombre
 * (ou très clair) si l'autre extrémité du dégradé tire trop dans l'autre sens.
 * Sans hex détecté (image…), on suppose un fond sombre.
 */
export function backgroundLuminance(backgroundValue: string): number {
  const hex = backgroundBaseHex(backgroundValue)
  if (!hex) return 0.05
  return luminance(hex)
}

/**
 * Couleur de référence du fond : l'hex d'un fond uni, ou la première couleur
 * d'un dégradé. null pour un fond image, dont les couleurs sont inconnues au
 * rendu (c'est l'octet du GIF qui décide).
 */
export function backgroundBaseHex(backgroundValue: string): string | null {
  return backgroundValue.match(/#[0-9a-fA-F]{6}/)?.[0] ?? null
}

// Point de bascule blanc/noir : en dessous de L≈0.179, le blanc contraste
// mieux que le noir (et inversement) — dérivé de la formule de contraste WCAG.
const FLIP = 0.179

/** Texte posé directement sur une couleur pleine (ex : pastille de filtre active) */
export function readableTextOn(hex: string): string {
  return luminance(hex) >= FLIP ? "#0f172a" : "#ffffff"
}

/** Palette de textes adaptée à la luminance du fond du profil */
export function foregroundFor(bgLuminance: number): ProfileFg {
  const light = bgLuminance >= FLIP
  return light
    ? {
        heading: "#0f172a",
        body: "rgba(15,23,42,0.78)",
        muted: "rgba(15,23,42,0.6)",
        faint: "rgba(15,23,42,0.45)",
        light,
      }
    : {
        heading: "#ffffff",
        body: "rgba(255,255,255,0.75)",
        muted: "rgba(255,255,255,0.58)",
        faint: "rgba(255,255,255,0.4)",
        light,
      }
}

function toHex(rgb: [number, number, number]): string {
  return "#" + rgb.map((v) => Math.round(Math.min(255, Math.max(0, v))).toString(16).padStart(2, "0")).join("")
}

/** Mélange deux couleurs : `t` = part de `b` (0 → a, 1 → b) */
function mix(a: string, b: string, t: number): string {
  const ra = hexToRgb(a)
  const rb = hexToRgb(b)
  if (!ra || !rb) return a
  return toHex([0, 1, 2].map((i) => ra[i] + (rb[i] - ra[i]) * t) as [number, number, number])
}

// Contraste minimum visé pour du texte courant (WCAG AA, 4.5:1). Les icônes
// seules s'en contenteraient de 3:1, mais les pastilles mélangent icône et
// libellé : une seule couleur pour les deux, calée sur l'exigence la plus forte.
export const AA_TEXT_CONTRAST = 4.5

/**
 * Rend `hex` lisible sur un fond de luminance `againstLum` en l'éclaircissant
 * (fond sombre) ou en l'assombrissant (fond clair) juste ce qu'il faut pour
 * atteindre `target`.
 *
 * Préférer ça à un repli sur blanc/noir : la teinte choisie par l'utilisateur
 * est conservée (un violet reste violet, il devient simplement assez clair
 * pour se détacher), là où un repli faisait disparaître la personnalisation
 * dès que l'accent était un peu trop proche du fond.
 */
export function ensureContrast(hex: string, againstLum: number, target = AA_TEXT_CONTRAST): string {
  const rgb = hexToRgb(hex)
  const dark = againstLum < FLIP
  if (!rgb) return dark ? "#ffffff" : "#0f172a"

  const toward = dark ? "#ffffff" : "#000000"
  const base = toHex(rgb)
  // 20 paliers de 5 % : le dernier vaut blanc (ou noir) pur, dont le contraste
  // est maximal sur un fond de l'autre famille — la boucle aboutit toujours.
  for (let step = 0; step <= 20; step++) {
    const candidate = step === 0 ? base : mix(base, toward, step * 0.05)
    if (contrastRatio(luminance(candidate), againstLum) >= target) return candidate
  }
  return dark ? "#ffffff" : "#0f172a"
}

/**
 * Accent utilisable comme couleur de texte sur le fond du profil, ajusté pour
 * rester lisible quelles que soient les deux couleurs choisies.
 */
export function accentTextColor(accentColor: string, bgLuminance: number): string {
  return ensureContrast(accentColor, bgLuminance)
}

/** Surface opaque d'un bouton/pastille posé sur le fond du profil */
export interface ProfileChip {
  /** Fond opaque, teinté par l'accent */
  background: string
  /** Icône et libellé — contraste ≥ 4.5:1 avec `background`, garanti */
  foreground: string
  /** Liseré qui détache la pastille du fond de page */
  border: string
  /** Ombre portée : seule séparation fiable au-dessus d'un fond image */
  shadow: string
}

// Part d'accent dans la surface : assez pour que la pastille soit visiblement
// teintée, assez peu pour que sa luminance reste celle de la famille (claire
// ou sombre) et donc prévisible.
const CHIP_ACCENT_MIX = 0.16
// Écart minimum entre la pastille et le fond de page : c'est ce qui la fait
// exister en tant que surface posée dessus. Volontairement bas (le liseré et
// l'ombre ci-dessous font le reste) pour garder une pastille franchement
// sombre sur un fond sombre — viser plus haut donnait une rangée de galets
// gris clair sur fond noir.
const CHIP_SURFACE_CONTRAST = 1.35

/**
 * Pastille des liens du profil. Deux propriétés tenues par construction :
 *
 *  - le fond est **opaque**, donc le contraste de l'icône est calculable. Avant,
 *    la surface était l'accent à 6 % d'opacité : l'icône se retrouvait en fait
 *    posée sur le fond de page — dégradé ou GIF compris, où aucun calcul n'est
 *    possible — et disparaissait dès que l'accent et le fond se ressemblaient ;
 *  - la pastille part du fond de page, éclairci (ou assombri) de 18 % puis
 *    teinté par l'accent : elle reste dans l'harmonie du profil tout en s'en
 *    détachant, au lieu d'être une plaque neutre posée là.
 */
export function chipFor(accentColor: string, bgLuminance: number, backgroundValue?: string): ProfileChip {
  const light = bgLuminance >= FLIP
  const bgHex = backgroundValue ? backgroundBaseHex(backgroundValue) : null
  // Fond image : couleurs inconnues, on part d'une base sombre fixe (le voile
  // posé par-dessus le GIF ramène de toute façon la page vers le sombre).
  const tinted = mix(bgHex ?? (light ? "#ffffff" : "#1a1a20"), accentColor, CHIP_ACCENT_MIX)
  // L'écart est obtenu par la même mécanique que les textes, donc garanti même
  // avec un accent qui tire vers le fond (un accent noir sur fond noir
  // annulait un simple éclaircissement appliqué avant la teinte).
  const background = bgHex ? ensureContrast(tinted, bgLuminance, CHIP_SURFACE_CONTRAST) : tinted
  return {
    background,
    foreground: ensureContrast(accentColor, luminance(background)),
    border: light ? "rgba(15,23,42,0.16)" : "rgba(255,255,255,0.2)",
    shadow: light ? "0 1px 3px rgba(15,23,42,0.12)" : "0 2px 10px rgba(0,0,0,0.45)",
  }
}
