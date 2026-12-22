// Small helpers shared by the client components and the server pages.

// Rating scale: green = great, amber = fine, red = poor. Kept clear of the orange brand accent.
export const rc = r => !r ? "rgba(255,255,255,.3)" : r >= 8 ? "#5ad48f" : r >= 6 ? "#f2c04e" : "#ff6470";

export const igdbImg = (id, size = "t_1080p") =>
  id ? `https://images.igdb.com/igdb/image/upload/${size}/${id}.jpg` : null;

export const slugify = s => (s || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "")
  .replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");

export const gameSlug = g => "/game/" + g.id + "-" + (g.title || g.name || "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");

export const coverUrl = (url, size = "t_cover_big") => {
  if (!url) return null;
  const u = url.startsWith("//") ? `https:${url}` : url;
  return u.replace(/t_(thumb|cover_small|cover_big|720p|1080p)/, size);
};

/**
 * Average colour of an image, nudged to a usable accent (not too dark, not grey).
 * IGDB serves images with `Access-Control-Allow-Origin: *`, so the canvas is not tainted.
 */
export function extractAccent(src) {
  return new Promise(resolve => {
    if (typeof window === "undefined" || !src) return resolve(null);
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.decoding = "async";
    img.onload = () => {
      try {
        const c = document.createElement("canvas");
        c.width = 24; c.height = 32;
        const ctx = c.getContext("2d", { willReadFrequently: true });
        ctx.drawImage(img, 0, 0, 24, 32);
        const d = ctx.getImageData(0, 0, 24, 32).data;
        // Weight each pixel by its saturation so the accent comes from the colourful parts.
        let r = 0, g = 0, b = 0, w = 0;
        for (let i = 0; i < d.length; i += 4) {
          const R = d[i], G = d[i + 1], B = d[i + 2];
          const max = Math.max(R, G, B), min = Math.min(R, G, B);
          const sat = max === 0 ? 0 : (max - min) / max;
          const lum = max / 255;
          const wt = sat * sat * (lum > .15 && lum < .97 ? 1 : .05) + .002;
          r += R * wt; g += G * wt; b += B * wt; w += wt;
        }
        resolve(toAccent(r / w, g / w, b / w));
      } catch { resolve(null); }
    };
    img.onerror = () => resolve(null);
    img.src = src;
  });
}

function toAccent(r, g, b) {
  // RGB → HSL, then clamp saturation and lightness into a readable range on a dark background.
  r /= 255; g /= 255; b /= 255;
  const max = Math.max(r, g, b), min = Math.min(r, g, b);
  let h = 0, s = 0;
  const l = (max + min) / 2;
  if (max !== min) {
    const dd = max - min;
    s = l > .5 ? dd / (2 - max - min) : dd / (max + min);
    h = max === r ? (g - b) / dd + (g < b ? 6 : 0) : max === g ? (b - r) / dd + 2 : (r - g) / dd + 4;
    h *= 60;
  }
  const S = Math.round(Math.min(.85, Math.max(.45, s)) * 100);
  const L = Math.round(Math.min(.68, Math.max(.58, l)) * 100);
  return `hsl(${Math.round(h)} ${S}% ${L}%)`;
}
