import heroApartmentLivingWebp from "../assets/temp-stock/hero-apartment-living.webp";
import heroApartmentLivingJpg from "../assets/temp-stock/hero-apartment-living.jpg";

/**
 * TEMPORARY HERO PHOTOGRAPHY NOTICE
 *
 * This image is a verified Unsplash stock photograph (free Unsplash License)
 * used temporarily to establish the architectural hospitality direction.
 * It does NOT depict an actual Peniel Apartments property and must not be
 * labelled or presented as Peniel photography.
 *
 * How to replace with authentic Peniel Apartments photography later:
 * 1. Add your optimised landscape WebP and JPEG files (recommended 1920x1280,
 *    3:2 ratio) inside src/assets/ (for example, src/assets/peniel-hero.webp
 *    and src/assets/peniel-hero.jpg).
 * 2. Update the two imports, width/height, alt text, and isTemporaryStock flag
 *    below. No component layout changes are required.
 */
export const HERO_MEDIA = Object.freeze({
  isTemporaryStock: true,
  webp: heroApartmentLivingWebp,
  fallback: heroApartmentLivingJpg,
  width: 1920,
  height: 1280,
  alt: "Sunlit contemporary apartment living room with a neutral linen sofa, terrazzo coffee table on a woven rug, oak sideboard, indoor greenery, and wide garden windows",
  source: Object.freeze({
    platform: "Unsplash",
    photoId: "aPD1yNUYP0w",
    photographer: "Cat Han",
    photographerHandle: "@figmentprints",
    sourceUrl:
      "https://unsplash.com/photos/brown-wooden-chair-beside-white-table-aPD1yNUYP0w",
    license: "Unsplash License",
    camera: "Canon EOS 5D Mark IV",
  }),
});
