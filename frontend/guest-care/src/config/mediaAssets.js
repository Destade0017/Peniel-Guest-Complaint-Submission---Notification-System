import heroApartmentLivingWebp from "../assets/temp-stock/hero-apartment-living.webp";
import heroApartmentLivingJpg from "../assets/temp-stock/hero-apartment-living.jpg";
import hospitalityBedroomSuiteWebp from "../assets/temp-stock/hospitality-bedroom-suite.webp";
import hospitalityBedroomSuiteJpg from "../assets/temp-stock/hospitality-bedroom-suite.jpg";
import assistanceHotelLoungeWebp from "../assets/temp-stock/assistance-hotel-lounge.webp";
import assistanceHotelLoungeJpg from "../assets/temp-stock/assistance-hotel-lounge.jpg";

// TEMPORARY STOCK IMAGERY NOTICE:
// All assets imported below are temporary Unsplash stock photographs
// approved for design and initial launch only. They do NOT depict actual
// Peniel Serviced Apartments properties and must be replaced with authentic
// Peniel photography once available. See src/assets/temp-stock/STOCK_MANIFEST.md.

const TEMPORARY_STOCK_NOTICE =
  "Temporary stock photograph (Unsplash License). Not an actual Peniel Serviced Apartments property.";

export const GUEST_CARE_MEDIA = Object.freeze({
  hero: Object.freeze({
    slot: "hero",
    purpose: "Main cinematic hero",
    isTemporaryStock: true,
    webp: heroApartmentLivingWebp,
    jpg: heroApartmentLivingJpg,
    fallback: heroApartmentLivingJpg,
    width: 1920,
    height: 1280,
    alt: "Sunlit contemporary apartment living area with a neutral linen sofa, white terrazzo coffee table on a woven rug, honey-oak sideboard, large indoor plant, and garden views through wide windows",
    source: Object.freeze({
      platform: "Unsplash",
      photoId: "aPD1yNUYP0w",
      photographer: "Cat Han",
      photographerHandle: "@figmentprints",
      sourceUrl:
        "https://unsplash.com/photos/brown-wooden-chair-beside-white-table-aPD1yNUYP0w",
      license: "Unsplash License",
      camera: "Canon EOS 5D Mark IV",
      temporaryNotice: TEMPORARY_STOCK_NOTICE,
    }),
  }),

  hospitalityBedroom: Object.freeze({
    slot: "hospitalityBedroom",
    purpose: "Hospitality showcase bedroom",
    isTemporaryStock: true,
    webp: hospitalityBedroomSuiteWebp,
    jpg: hospitalityBedroomSuiteJpg,
    fallback: hospitalityBedroomSuiteJpg,
    width: 1280,
    height: 852,
    alt: "Calm modern bedroom suite featuring a neatly made white bed with patterned throw and pillows, sage-toned canopy frame, framed artwork, warm bedside sconce, and pale oak media wall with soft ambient lighting",
    source: Object.freeze({
      platform: "Unsplash",
      photoId: "mVLMZiILyxM",
      photographer: "Huy Nguyen",
      photographerHandle: "@huynguyen_pch",
      sourceUrl:
        "https://unsplash.com/photos/black-flat-screen-tv-on-brown-wooden-tv-rack-mVLMZiILyxM",
      license: "Unsplash License",
      camera: "NIKON Z 6",
      temporaryNotice: TEMPORARY_STOCK_NOTICE,
    }),
  }),

  assistanceLounge: Object.freeze({
    slot: "assistanceLounge",
    purpose: "Assistance and lounge section",
    isTemporaryStock: true,
    webp: assistanceHotelLoungeWebp,
    jpg: assistanceHotelLoungeJpg,
    fallback: assistanceHotelLoungeJpg,
    width: 1200,
    height: 800,
    alt: "Quiet, softly lit evening hotel lounge with upholstered neutral armchairs, a cushioned ottoman topped with a moss centerpiece, warm floor lamps, dark stone walls, and a patterned sage-and-grey rug",
    source: Object.freeze({
      platform: "Unsplash",
      photoId: "3yXmsLghPX4",
      photographer: "Yanhao Fang",
      photographerHandle: "@alamanga",
      sourceUrl:
        "https://unsplash.com/photos/modern-lounge-area-with-comfortable-seating-and-lamps-3yXmsLghPX4",
      license: "Unsplash License",
      camera: "Canon EOS R10",
      temporaryNotice: TEMPORARY_STOCK_NOTICE,
    }),
  }),
});
