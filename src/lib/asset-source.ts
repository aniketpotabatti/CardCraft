const stockMime = "application/vnd.cardcraft.unsplash+json";

export interface UnsplashPhoto {
  id: string;
  description: string;
  thumbnail: string;
  url: string;
  width: number;
  height: number;
  photographer: string;
  profile: string;
  page: string;
  downloadLocation?: string;
}

export type UnsplashAttribution = Pick<UnsplashPhoto, "photographer" | "profile" | "page">;

function trustedUrl(value: unknown, host: string): value is string {
  if (typeof value !== "string") return false;
  try {
    const url = new URL(value);
    return url.origin === `https://${host}` && !url.username && !url.password;
  } catch {
    return false;
  }
}

export function stockAssetBlob(photo: UnsplashPhoto): Blob {
  const { url, description, photographer, profile, page, width, height } = photo;
  return new Blob([JSON.stringify({ url, description, photographer, profile, page, width, height })], { type: stockMime });
}

export async function assetSource(blob: Blob): Promise<{ url: string; name?: string; width?: number; height?: number; unsplash?: UnsplashAttribution; isFont?: boolean }> {
  if (blob.type !== stockMime) return { url: URL.createObjectURL(blob), ...(blob.type.startsWith("font/") ? { isFont: true } : {}) };
  if (blob.size > 16_384) throw new Error("The stock photo reference is too large.");
  const { url, description, photographer, profile, page, width, height } = JSON.parse(await blob.text());
  if (!trustedUrl(url, "images.unsplash.com") || !trustedUrl(profile, "unsplash.com") ||
      !trustedUrl(page, "unsplash.com") || typeof photographer !== "string") {
    throw new Error("The Unsplash photo reference is invalid.");
  }
  return {
    url,
    name: typeof description === "string" && description ? description : "Unsplash photo",
    ...(Number.isFinite(width) && Number.isFinite(height) && width > 0 && height > 0 ? { width, height } : {}),
    unsplash: { photographer, profile, page },
  };
}
