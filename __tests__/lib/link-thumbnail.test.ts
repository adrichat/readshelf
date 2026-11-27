import { describe, it, expect } from "vitest"
import { providerThumbnail, extractImageFromHtml, isPublicAddress } from "@/lib/link-thumbnail"

describe("providerThumbnail", () => {
  it("derives the thumbnail of a classic YouTube link", () => {
    expect(providerThumbnail("https://www.youtube.com/watch?v=dQw4w9WgXcQ")).toBe(
      "https://i.ytimg.com/vi/dQw4w9WgXcQ/hqdefault.jpg"
    )
  })

  it("handles youtu.be, shorts and live links", () => {
    const expected = "https://i.ytimg.com/vi/dQw4w9WgXcQ/hqdefault.jpg"
    expect(providerThumbnail("https://youtu.be/dQw4w9WgXcQ")).toBe(expected)
    expect(providerThumbnail("https://www.youtube.com/shorts/dQw4w9WgXcQ")).toBe(expected)
    expect(providerThumbnail("https://m.youtube.com/live/dQw4w9WgXcQ?t=12")).toBe(expected)
  })

  it("returns null for a YouTube channel (no deducible thumbnail)", () => {
    expect(providerThumbnail("https://www.youtube.com/@ma_chaine")).toBeNull()
  })

  it("rejects a malformed video id", () => {
    expect(providerThumbnail("https://www.youtube.com/watch?v=tooshort")).toBeNull()
  })

  it("derives a Dailymotion thumbnail", () => {
    expect(providerThumbnail("https://www.dailymotion.com/video/x8abcde")).toBe(
      "https://www.dailymotion.com/thumbnail/video/x8abcde"
    )
  })

  it("is not fooled by a lookalike host", () => {
    expect(providerThumbnail("https://youtube.com.evil.test/watch?v=dQw4w9WgXcQ")).toBeNull()
  })

  it("returns null for an unknown platform", () => {
    expect(providerThumbnail("https://example.com/article")).toBeNull()
  })

  it("returns null for an unparsable value", () => {
    expect(providerThumbnail("pas une url")).toBeNull()
  })
})

describe("extractImageFromHtml", () => {
  it("reads og:image", () => {
    const html = `<head><meta property="og:image" content="https://cdn.test/a.jpg"></head>`
    expect(extractImageFromHtml(html, "https://site.test/p")).toBe("https://cdn.test/a.jpg")
  })

  it("prefers og:image over twitter:image", () => {
    const html = `
      <meta name="twitter:image" content="https://cdn.test/twitter.jpg">
      <meta property="og:image" content="https://cdn.test/og.jpg">`
    expect(extractImageFromHtml(html, "https://site.test/p")).toBe("https://cdn.test/og.jpg")
  })

  it("falls back to twitter:image", () => {
    const html = `<meta name="twitter:image" content="https://cdn.test/t.jpg">`
    expect(extractImageFromHtml(html, "https://site.test/p")).toBe("https://cdn.test/t.jpg")
  })

  it("resolves a relative URL against the page", () => {
    const html = `<meta property="og:image" content="/img/cover.png">`
    expect(extractImageFromHtml(html, "https://site.test/articles/1")).toBe("https://site.test/img/cover.png")
  })

  it("decodes HTML entities in the attribute", () => {
    const html = `<meta property="og:image" content="https://cdn.test/a.jpg?w=1&amp;h=2">`
    expect(extractImageFromHtml(html, "https://site.test/p")).toBe("https://cdn.test/a.jpg?w=1&h=2")
  })

  it("accepts single-quoted attributes", () => {
    const html = `<meta property='og:image' content='https://cdn.test/a.jpg'>`
    expect(extractImageFromHtml(html, "https://site.test/p")).toBe("https://cdn.test/a.jpg")
  })

  it("ignores a javascript: candidate", () => {
    const html = `<meta property="og:image" content="javascript:alert(1)">`
    expect(extractImageFromHtml(html, "https://site.test/p")).toBeNull()
  })

  it("returns null when the page declares no preview image", () => {
    expect(extractImageFromHtml("<html><head><title>x</title></head></html>", "https://site.test")).toBeNull()
  })
})

describe("isPublicAddress", () => {
  it("rejects loopback, private and link-local addresses", () => {
    for (const ip of ["127.0.0.1", "10.1.2.3", "172.16.0.1", "192.168.1.1", "169.254.169.254", "0.0.0.0"]) {
      expect(isPublicAddress(ip), ip).toBe(false)
    }
  })

  it("rejects IPv6 loopback, ULA and IPv4-mapped private addresses", () => {
    for (const ip of ["::1", "fc00::1", "fe80::1", "::ffff:127.0.0.1"]) {
      expect(isPublicAddress(ip), ip).toBe(false)
    }
  })

  it("accepts public addresses", () => {
    expect(isPublicAddress("93.184.216.34")).toBe(true)
    expect(isPublicAddress("2606:2800:220:1::")).toBe(true)
  })
})
