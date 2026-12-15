/* Item pictures: the prompt is built from the item name only (cleaned), so nothing else a user types reaches the image model. */
export const IMAGE_MODEL = '@cf/black-forest-labs/flux-1-schnell';
export const IMAGE_COUNT = 3; // options shown to the owner; the model varies a lot, so a few picks beat one try

export function cleanImageRequest(body) {
  const name = String((body && body.name) || '').replace(/[^\p{L}\p{N} '&.-]/gu, ' ').replace(/\s+/g, ' ').trim().slice(0, 40);
  return name ? { name } : null;
}

export const imagePrompt = (name) =>
  `${name} (the food, not an animal), one single whole item centered, whole and not cut open, botanically accurate shape, ` +
  'cute sticker illustration, flat vector style, bold clean shapes with soft shading, pure white background, no text';
