import { describe, it, expect } from "vitest"
import {
  AA_TEXT_CONTRAST,
  accentTextColor,
  backgroundLuminance,
  chipFor,
  contrastRatio,
  ensureContrast,
  luminance,
} from "@/lib/profile-colors"

// Les presets proposés dans /dashboard/appearance, plus les cas extrêmes que
// le sélecteur de couleur libre autorise.
const ACCENTS = [
  "#d97706", // ambre (défaut)
  "#7c3aed", // violet
  "#2563eb", // bleu
  "#059669", // émeraude
  "#dc2626", // rouge
  "#db2777", // rose
  "#0891b2", // cyan
  "#65a30d", // vert
  "#ffffff",
  "#000000",
  "#0a0a0a", // quasi identique au fond « Nuit profonde »
  "#151538", // identique au fond « Encre »
]

const BACKGROUNDS = [
  "#0a0a0a", // nuit profonde
  "#151538", // encre
  "#12291a", // forêt
  "#2e0f1a", // bordeaux
  "#1b2735", // ardoise
  "#251233", // prune
  "#ffffff",
  "#f5f5f5",
  "#808080", // luminance intermédiaire, le cas le plus défavorable
  "linear-gradient(160deg, #4c1d95 0%, #0a0a0a 100%)",
]

function ratio(a: string, b: string): number {
  return contrastRatio(luminance(a), luminance(b))
}

describe("chipFor", () => {
  it("garantit un contraste AA entre l'icône et sa pastille, pour toute combinaison accent/fond", () => {
    for (const background of BACKGROUNDS) {
      const bgLum = backgroundLuminance(background)
      for (const accent of ACCENTS) {
        const chip = chipFor(accent, bgLum, background)
        expect(
          ratio(chip.foreground, chip.background),
          `accent ${accent} sur fond ${background}`
        ).toBeGreaterThanOrEqual(AA_TEXT_CONTRAST)
        // La pastille doit aussi se voir comme surface posée sur la page,
        // sinon l'icône est lisible mais le bouton, lui, n'existe pas.
        expect(
          ratio(chip.background, background.startsWith("#") ? background : "#4c1d95"),
          `pastille ${accent} sur fond ${background}`
        ).toBeGreaterThan(1.25)
      }
    }
  })

  it("garde la pastille dans la famille du fond (sombre sur sombre, claire sur clair)", () => {
    const dark = chipFor("#d97706", backgroundLuminance("#0a0a0a"), "#0a0a0a")
    const light = chipFor("#d97706", backgroundLuminance("#ffffff"), "#ffffff")
    expect(luminance(dark.background)).toBeLessThan(0.1)
    expect(luminance(light.background)).toBeGreaterThan(0.5)
  })

  it("traite un fond image comme sombre (luminance inconnue au rendu)", () => {
    const chip = chipFor("#2563eb", 0)
    expect(luminance(chip.background)).toBeLessThan(0.1)
    expect(ratio(chip.foreground, chip.background)).toBeGreaterThanOrEqual(AA_TEXT_CONTRAST)
  })
})

describe("accentTextColor", () => {
  it("garantit un contraste AA avec le fond de page, pour toute combinaison", () => {
    for (const background of BACKGROUNDS) {
      const bgLum = backgroundLuminance(background)
      for (const accent of ACCENTS) {
        expect(
          contrastRatio(luminance(accentTextColor(accent, bgLum)), bgLum),
          `accent ${accent} sur fond ${background}`
        ).toBeGreaterThanOrEqual(AA_TEXT_CONTRAST)
      }
    }
  })

  it("laisse intact un accent déjà lisible", () => {
    // Ambre sur noir : 6.2:1, aucune raison de le retoucher
    expect(accentTextColor("#d97706", backgroundLuminance("#0a0a0a"))).toBe("#d97706")
  })

  it("conserve la teinte plutôt que de retomber sur du blanc", () => {
    // Bleu sur ardoise : 2.9:1 avant, donc éclairci — mais toujours bleu
    const adjusted = accentTextColor("#2563eb", backgroundLuminance("#1b2735"))
    expect(adjusted).not.toBe("#ffffff")
    const [r, g, b] = [1, 3, 5].map((i) => parseInt(adjusted.slice(i, i + 2), 16))
    expect(b).toBeGreaterThan(r)
    expect(b).toBeGreaterThan(g)
  })
})

describe("ensureContrast", () => {
  it("accepte une cible plus basse (contraste non textuel)", () => {
    const relaxed = ensureContrast("#2563eb", backgroundLuminance("#1b2735"), 3)
    expect(contrastRatio(luminance(relaxed), backgroundLuminance("#1b2735"))).toBeGreaterThanOrEqual(3)
  })

  it("retombe sur blanc ou noir si la couleur est invalide", () => {
    expect(ensureContrast("pas-une-couleur", 0)).toBe("#ffffff")
    expect(ensureContrast("pas-une-couleur", 1)).toBe("#0f172a")
  })
})
