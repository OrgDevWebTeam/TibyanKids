import { type CSSProperties, useId } from "react";
import greenUrl from "@/assets/dashboard/planet-green.webp";
import roseUrl from "@/assets/dashboard/planet-rose.webp";
import yellowUrl from "@/assets/child/planet-yellow.webp";
import violetUrl from "@/assets/dashboard/planet-blue.webp";
import planet6Url from "@/assets/child/planet6.webp";

// Figma "Child World · 6–8", component "CW/Planet group art": the Brand assets "planet Group1–5"
// art, a planet with its soft glow and its lesson words around the top (the Future skills planet
// has puzzle pieces instead). Every value here is the variant's, at 100%: the planet image box is
// 240px, and the art is scaled as a whole so the image fits its slot, as the component asks
// ("never restyle"). The Arabic frames use the RTL variants, which have their own word places.

export type PlanetName = "faith" | "quran" | "arabic" | "manners" | "future";

/** A word or a puzzle piece: its box, the top left of its bounds and Figma's rotation. */
type Piece = { x: number; y: number; w: number; h: number; rotation: number };

type Art = {
  /** The variant's box. */
  width: number;
  height: number;
  image: { src: string; x: number; y: number };
  /** The soft glow (205.33px, 22%, layer blur 60). */
  glow: { x: number; y: number; color: string };
  /** The words: their size, the colour of their 1px-ish shadow below, and their places. */
  words?: { size: number; shadow: string; dy: number; ltr: Piece[]; rtl: Piece[] };
  /** The Future skills planet's three puzzle pieces (world/star with an Aurora Mint shadow). */
  pieces?: Piece[];
};

const ART: Record<PlanetName, Art> = {
  // Group1 · Future skills (green).
  future: {
    width: 240,
    height: 259,
    image: { src: greenUrl, x: 0, y: 18.36 },
    glow: { x: 17.33, y: 35.69, color: "#11a56b" },
    pieces: [
      { x: 101.42, y: -7, w: 44.78, h: 45, rotation: 155.67 },
      { x: 28.43, y: 12.48, w: 44.77, h: 45, rotation: 2.65 },
      { x: 186.94, y: 38, w: 44.78, h: 45, rotation: 2.65 },
    ],
  },
  // Group2 · Manners (coral).
  manners: {
    width: 461,
    height: 262,
    image: { src: planet6Url, x: 104.65, y: 21.89 },
    glow: { x: 121.99, y: 39.22, color: "#ff7a59" },
    words: {
      size: 37.74,
      shadow: "#ff7a59",
      dy: 1.26,
      ltr: [
        { x: 6.47, y: 8.14, w: 137, h: 65, rotation: 25.53 },
        { x: 158.01, y: -15.46, w: 143, h: 65, rotation: -2.62 },
        { x: 302.16, y: 13.65, w: 155, h: 65, rotation: -36.07 },
      ],
      rtl: [
        { x: 24.06, y: 16.55, w: 98, h: 65, rotation: 25.53 },
        { x: 187.48, y: -14.11, w: 84, h: 65, rotation: -2.62 },
        { x: 335.3, y: 37.79, w: 73, h: 65, rotation: -36.07 },
      ],
    },
  },
  // Group3 · Quran (violet).
  quran: {
    width: 373,
    height: 273,
    image: { src: violetUrl, x: 59.86, y: 32.65 },
    glow: { x: 77.2, y: 49.99, color: "#7c5cff" },
    words: {
      size: 40.82,
      shadow: "#7c5cff",
      dy: 1.36,
      ltr: [
        { x: 1.74, y: 27.26, w: 133, h: 70, rotation: 6.91 },
        { x: 105.67, y: -25, w: 162, h: 70, rotation: -4.13 },
        { x: 209.67, y: 35, w: 151, h: 70, rotation: -13.42 },
      ],
      rtl: [
        { x: 1, y: 18.56, w: 98, h: 70, rotation: 30.79 },
        { x: 125.17, y: -8, w: 136, h: 70, rotation: -10.8 },
        { x: 263.55, y: 48.24, w: 86, h: 70, rotation: -32.28 },
      ],
    },
  },
  // Group4 · Arabic (yellow): the same three letters in both directions.
  arabic: {
    width: 240,
    height: 272,
    image: { src: yellowUrl, x: 0, y: 31.3 },
    glow: { x: 17.33, y: 48.64, color: "#e5a300" },
    words: {
      size: 54.92,
      shadow: "#ffc53d",
      dy: 1.37,
      ltr: [
        { x: 26.54, y: 6.84, w: 49, h: 94, rotation: 17.64 },
        { x: 112.29, y: -16, w: 49, h: 94, rotation: -13.6 },
        { x: 190.76, y: 40.42, w: 15.38, h: 62.99, rotation: -24.75 },
      ],
      rtl: [
        { x: 26.54, y: 6.84, w: 49, h: 94, rotation: 17.64 },
        { x: 112.29, y: -16, w: 49, h: 94, rotation: -13.6 },
        { x: 190.76, y: 40.42, w: 15.38, h: 62.99, rotation: -24.75 },
      ],
    },
  },
  // Group5 · Faith (pink).
  faith: {
    width: 282,
    height: 240,
    image: { src: roseUrl, x: 14.06, y: 0 },
    glow: { x: 31.39, y: 17.33, color: "#ff8ad8" },
    words: {
      size: 31.01,
      shadow: "#ff8ad8",
      dy: 1.03,
      ltr: [
        { x: 1, y: 2.23, w: 86, h: 53, rotation: 20.15 },
        { x: 115.15, y: -13.63, w: 77, h: 53, rotation: -1.8 },
        { x: 197.41, y: 25.56, w: 62, h: 53, rotation: -30.65 },
      ],
      rtl: [
        { x: 5.22, y: 3.78, w: 77, h: 53, rotation: 20.15 },
        { x: 122.15, y: -13.4, w: 63, h: 53, rotation: -1.8 },
        { x: 198.27, y: 26.07, w: 60, h: 53, rotation: -30.65 },
      ],
    },
  },
};

const IMAGE = 240;

/** The planet's own picture, without its words and glow. */
export const planetImage = (planet: PlanetName) => ART[planet].image.src;

/**
 * How a planet is drawn on the Space home's journey map (Figma "CW/World planet"): "rest" (Not
 * started), "ring" (In progress or Completed) or "here" (Selected, the rocket is by it).
 */
export type MapState = "rest" | "ring" | "here";

type Shift = { x: number; y: number };

/**
 * The journey map's own art, in the desktop frames' pixels: the planet image's size, and how far its
 * centre sits from the ring's centre. The planet sits a little low, to leave room for its words.
 */
const ON_MAP: Record<PlanetName, Record<MapState, { image: number; ltr: Shift; rtl: Shift }>> = {
  arabic: {
    rest: { image: 108.24, ltr: { x: 0, y: 8.33 }, rtl: { x: 0, y: 8.33 } },
    ring: { image: 98.71, ltr: { x: 0.11, y: 8.88 }, rtl: { x: 0.11, y: 8.88 } },
    here: { image: 110.21, ltr: { x: -0.1, y: 9.48 }, rtl: { x: -0.1, y: 9.48 } },
  },
  quran: {
    rest: { image: 108.24, ltr: { x: 0, y: 8.33 }, rtl: { x: 0, y: 8.33 } },
    ring: { image: 102.08, ltr: { x: -4.26, y: 9.32 }, rtl: { x: -1.11, y: 8.01 } },
    here: { image: 110.21, ltr: { x: -4.6, y: 10.06 }, rtl: { x: -1.2, y: 8.65 } },
  },
  manners: {
    rest: { image: 108.24, ltr: { x: 0, y: 8.33 }, rtl: { x: 0, y: 8.33 } },
    ring: { image: 98.71, ltr: { x: 0.11, y: 8.88 }, rtl: { x: 0.11, y: 8.88 } },
    here: { image: 103.91, ltr: { x: -0.19, y: 7.17 }, rtl: { x: -1.85, y: 6.79 } },
  },
  faith: {
    rest: { image: 117.77, ltr: { x: 0, y: 5.47 }, rtl: { x: 0, y: 5.47 } },
    ring: { image: 98.71, ltr: { x: 0.11, y: 8.88 }, rtl: { x: 0.11, y: 8.88 } },
    here: { image: 103.91, ltr: { x: -1.95, y: 4.37 }, rtl: { x: -1.95, y: 4.37 } },
  },
  future: {
    rest: { image: 108.24, ltr: { x: 1.5, y: 7 }, rtl: { x: 1.5, y: 7 } },
    ring: { image: 98.71, ltr: { x: 0.11, y: 8.88 }, rtl: { x: 0.11, y: 8.88 } },
    here: { image: 103.91, ltr: { x: 0.12, y: 6.63 }, rtl: { x: 0.12, y: 6.63 } },
  },
};

/** The map is built at 125% of the desktop frames and scaled down (space-home.tsx). */
const MAP_UNIT = 1.25;

type Words = NonNullable<Art["words"]>;

// The map's words ("Brand assets Group 15" and "Group 17"), in the art's units: the image box is
// 240px at 0, 0.
const QURAN_REST: Words = {
  size: 36.58,
  shadow: "#7c5cff",
  dy: 1.35,
  ltr: [
    { x: -39.65, y: -3.06, w: 119.77, h: 63.15, rotation: 14.15 },
    { x: 56.75, y: -49.62, w: 145.9, h: 63.15, rotation: -4.03 },
    { x: 153, y: 6.92, w: 135.01, h: 63.15, rotation: -24.05 },
  ],
  rtl: [
    { x: -36.32, y: 4.07, w: 89.28, h: 63.15, rotation: 14.15 },
    { x: 56.75, y: -46.3, w: 121.95, h: 63.15, rotation: -4.03 },
    { x: 169.63, y: 13.57, w: 78.4, h: 63.15, rotation: -24.05 },
  ],
};

/** Closer together, so they stay inside the ring. */
const QURAN_RINGED: Words = {
  ...QURAN_REST,
  ltr: [
    { x: -15.9, y: 1.92, w: 119.77, h: 63.15, rotation: 9.22 },
    { x: 57.25, y: -45.19, w: 145.9, h: 63.15, rotation: -4.03 },
    { x: 135.56, y: 7.08, w: 135.01, h: 63.15, rotation: -15.16 },
  ],
  rtl: [
    { x: -26.35, y: 4.36, w: 89.28, h: 63.15, rotation: 14.15 },
    { x: 70.25, y: -37.35, w: 121.95, h: 63.15, rotation: -10.8 },
    { x: 175.56, y: 27.42, w: 78.4, h: 63.15, rotation: -26.07 },
  ],
};

/** In Arabic the first word is on the right here, unlike the Welcome's art. */
const FAITH_WORDS: Words = {
  size: 36.58,
  shadow: "#ff8ad8",
  dy: 1.05,
  ltr: [
    { x: -25.29, y: -1.43, w: 101.9, h: 63.17, rotation: 20.12 },
    { x: 99.96, y: -19.75, w: 91.7, h: 63.17, rotation: 1.94 },
    { x: 186.51, y: 26.88, w: 73.36, h: 63.17, rotation: -27.66 },
  ],
  rtl: [
    { x: 184.51, y: -8.36, w: 90.48, h: 63.58, rotation: -32.1 },
    { x: 98.36, y: -42.7, w: 75.81, h: 63.58, rotation: -1.8 },
    { x: -13.65, y: -20.54, w: 70.92, h: 63.58, rotation: 32 },
  ],
};

/**
 * The Manners planet's words on the map follow a circle around it ("curved labels"): each word's
 * middle is this many degrees from the top, clockwise. The frames centre the letters on a 121.5px
 * circle, so their baseline is a little inside it.
 */
const CURVE = {
  radius: 125.5,
  size: 34.5,
  shadow: "drop-shadow(0 1.13px 0 #ff7a59)",
  rest: { ltr: [-66.41, 5.4, 73.27], rtl: [55.07, 2.97, -43.19] },
  here: { ltr: [-69.57, 0, 65.8], rtl: [46.2, 0, -43.19] },
};

function mapWords(planet: PlanetName, state: MapState): Words | undefined {
  if (planet === "quran") return state === "rest" ? QURAN_REST : QURAN_RINGED;
  if (planet === "faith") return FAITH_WORDS;
  if (planet === "manners") return undefined;
  const { words, image } = ART[planet];
  if (!words) return undefined;
  const shift = (piece: Piece) => ({ ...piece, x: piece.x - image.x, y: piece.y - image.y });
  return { ...words, ltr: words.ltr.map(shift), rtl: words.rtl.map(shift) };
}

/** The art of a planet on the map: the image box at 0, 0, and the map's words. */
function mapArt(planet: PlanetName, state: MapState): Art {
  const { image, glow, pieces } = ART[planet];
  return {
    width: IMAGE,
    height: IMAGE,
    image: { src: image.src, x: 0, y: 0 },
    glow: { ...glow, x: glow.x - image.x, y: glow.y - image.y },
    words: mapWords(planet, state),
    pieces: pieces?.map((piece) => ({ ...piece, x: piece.x - image.x, y: piece.y - image.y })),
  };
}

function mapTransform(planet: PlanetName, state: MapState, rtl: boolean): string {
  const place = ON_MAP[planet][state];
  const { x, y } = rtl ? place.rtl : place.ltr;
  const scale = (place.image * MAP_UNIT) / IMAGE;
  return `translate(${x * MAP_UNIT}px, ${y * MAP_UNIT}px) scale(${scale})`;
}

/** The words along the circle. An SVG text path keeps the Arabic letters joined. */
function CurvedWords({
  words,
  rtl,
  state,
}: {
  words: readonly string[];
  rtl: boolean;
  state: MapState;
}) {
  const id = useId();
  const r = CURVE.radius;
  const angles = CURVE[state === "rest" ? "rest" : "here"][rtl ? "rtl" : "ltr"];
  return (
    <svg
      className="cw-art-curve"
      viewBox={`${-IMAGE / 2} ${-IMAGE / 2} ${IMAGE} ${IMAGE}`}
      style={{ filter: CURVE.shadow }}
    >
      <path id={id} d={`M ${-r} 0 A ${r} ${r} 0 0 1 ${r} 0`} fill="none" />
      {words.map((word, index) => (
        <text
          key={word}
          fontSize={CURVE.size}
          textAnchor="middle"
          direction={rtl ? "rtl" : "ltr"}
          transform={`rotate(${angles[index] ?? 0})`}
        >
          <textPath href={`#${id}`} startOffset="50%">
            {word}
          </textPath>
        </text>
      ))}
    </svg>
  );
}

/**
 * Where a piece goes: Figma gives the top left of a rotated layer's bounds, so the piece is
 * centred on the middle of those bounds and turned there. Figma turns counter-clockwise for a
 * positive angle, CSS clockwise.
 */
function place({ x, y, w, h, rotation }: Piece): CSSProperties {
  const angle = (Math.abs(rotation) * Math.PI) / 180;
  const cos = Math.abs(Math.cos(angle));
  const sin = Math.abs(Math.sin(angle));
  return {
    left: x + (w * cos + h * sin) / 2,
    top: y + (w * sin + h * cos) / 2,
    transform: `translate(-50%, -50%) rotate(${-rotation}deg)`,
  };
}

// The Vector layer of "planet Group1" (Copy as SVG): a puzzle piece, white with a mint edge below.
const PUZZLE =
  "M37.5852 12.6289L36.4658 11.5095C35.5725 10.7278 34.9652 10.1711 34.2323 9.49939L34.227 9.49454C33.4918 8.82063 32.9957 8.48708 32.324 7.81544C31.6524 7.25574 30.7569 6.47216 30.6449 6.36022C30.533 6.24827 29.8613 5.68857 29.8613 5.68857L29.1591 5.02724C28.8649 4.75742 25.2207 1.4185 25.2207 1.4185C24.6961 0.93782 24.0826 0.565648 23.415 0.323237C22.7474 0.0808252 22.039 -0.0270788 21.33 0.00568652C20.6211 0.0384517 19.9256 0.211244 19.2832 0.514198C18.6409 0.817151 18.0642 1.24433 17.5862 1.77135L13.9974 5.72572C13.729 6.02126 13.544 6.3834 13.4614 6.77483C13.3788 7.16626 13.4015 7.5728 13.5273 7.95254C13.6531 8.33229 13.8774 8.67149 14.177 8.93518C14.4766 9.19887 14.8407 9.3775 15.2319 9.45267C16.209 9.64099 17.1186 10.0877 17.8671 10.7467C18.6156 11.4057 19.1758 12.2533 19.4902 13.2021C19.8045 14.1508 19.8616 15.1666 19.6555 16.1447C19.4494 17.1228 18.9876 18.0278 18.3177 18.7667C17.6478 19.5056 16.7939 20.0515 15.844 20.3483C14.8941 20.6451 13.8826 20.682 12.9136 20.4552C11.9446 20.2284 11.0531 19.7462 10.3309 19.0581C9.60876 18.3701 9.08206 17.5011 8.80504 16.5406C8.6945 16.1561 8.48394 15.8082 8.19506 15.5326C7.90619 15.2571 7.54946 15.0639 7.16166 14.9731C6.77385 14.8822 6.36899 14.8969 5.98883 15.0157C5.60867 15.1345 5.26696 15.3531 4.99893 15.6489L1.41018 19.6055C0.932163 20.1325 0.56215 20.749 0.321269 21.4199C0.0803877 22.0907 -0.0266427 22.8027 0.00628873 23.5152C0.0392203 24.2278 0.211469 24.9269 0.513199 25.5726C0.814929 26.2184 1.24023 26.7981 1.76482 27.2788L5.70312 30.8853C5.99756 31.1548 6.21519 31.4983 6.33357 31.8805C6.45195 32.2626 6.46679 32.6695 6.37657 33.0592C6.28635 33.449 6.09433 33.8074 5.82031 34.0976C5.54628 34.3878 5.20017 34.5993 4.81766 34.7102C3.86207 34.9878 2.99751 35.5165 2.31301 36.2418C1.62851 36.967 1.14882 37.8626 0.923325 38.8364C0.697834 39.8101 0.734698 40.8268 1.03012 41.7817C1.32555 42.7366 1.86885 43.5952 2.60408 44.2691C3.33932 44.9431 4.2399 45.4079 5.2131 45.6158C6.1863 45.8237 7.19692 45.7672 8.1409 45.452C9.08488 45.1368 9.92809 44.5744 10.5837 43.8227C11.2393 43.0709 11.6836 42.1571 11.8709 41.1751C11.9455 40.7821 12.123 40.4162 12.3853 40.1152C12.6475 39.8142 12.9849 39.5889 13.3626 39.4627C13.7404 39.3364 14.1449 39.3138 14.5344 39.397C14.9239 39.4802 15.2843 39.6663 15.5785 39.9362L19.5169 43.5449C20.0415 44.0256 20.655 44.3977 21.3226 44.6402C21.9902 44.8826 22.6987 44.9905 23.4076 44.9577C24.1165 44.9249 24.812 44.7521 25.4544 44.4492C26.0968 44.1462 26.6734 43.7191 27.1514 43.192L30.7402 39.2377C31.0086 38.9421 31.1936 38.58 31.2762 38.1886C31.3588 37.7971 31.3361 37.3906 31.2103 37.0108C31.0845 36.6311 30.8602 36.2919 30.5606 36.0282C30.261 35.7645 29.8969 35.5859 29.5058 35.5107C28.5286 35.3224 27.619 34.8757 26.8705 34.2167C26.122 33.5577 25.5618 32.7101 25.2474 31.7613C24.9331 30.8125 24.876 29.7968 25.0821 28.8187C25.2882 27.8406 25.75 26.9356 26.4199 26.1967C27.0898 25.4578 27.9437 24.9119 28.8936 24.6151C29.8435 24.3183 30.855 24.2814 31.824 24.5082C32.793 24.7349 33.6845 25.2172 34.4067 25.9052C35.1288 26.5933 35.6555 27.4623 35.9326 28.4228C36.0431 28.8073 36.2537 29.1552 36.5425 29.4308C36.8314 29.7063 37.1881 29.8995 37.5759 29.9903C37.9637 30.0812 38.3686 30.0664 38.7488 29.9476C39.1289 29.8288 39.4706 29.6103 39.7387 29.3145L43.3274 25.3579C43.8054 24.8309 44.1754 24.2144 44.4163 23.5435C44.6572 22.8727 44.7642 22.1607 44.7313 21.4482C44.6984 20.7356 44.5261 20.0365 44.2244 19.3908C43.9227 18.745 43.4974 18.1653 42.9728 17.6846L39.0345 14.0781C38.74 13.8086 37.8091 12.8528 37.5852 12.6289Z";

// The exported piece is the second one, already turned 2.65°: the others turn from there.
const PUZZLE_TURN = 2.65;

type PlanetArtProps = {
  planet: PlanetName;
  /** The three words, from start to end of the art (the Future skills planet has none). */
  words?: readonly string[];
  rtl: boolean;
  /** The glow colour, when a screen uses another one (the Space home uses world/planet/*). */
  glow?: string;
  /** Drawn on the Space home's journey map, which has its own sizes and word places. */
  onMap?: MapState;
};

/**
 * The art, drawn so its planet image's centre is at its parent's origin (the ring's centre on the
 * journey map), and scaled by the `--cw-art-scale` of the orbit (the planet image's size in the
 * frame over 240px), or by the map's own sizes with `onMap`. Decorative.
 */
export function PlanetArt({ planet, words, rtl, glow, onMap }: PlanetArtProps) {
  const art = onMap ? mapArt(planet, onMap) : ART[planet];
  const centreX = art.image.x + IMAGE / 2;
  const centreY = art.image.y + IMAGE / 2;
  const places = art.words ? (rtl ? art.words.rtl : art.words.ltr) : [];
  const pieces = art.pieces ?? [];

  return (
    <span
      className="cw-art"
      style={{
        width: art.width,
        height: art.height,
        left: -centreX,
        top: -centreY,
        transformOrigin: `${centreX}px ${centreY}px`,
        transform: onMap && mapTransform(planet, onMap, rtl),
      }}
    >
      <span
        className="cw-art-glow"
        style={{ left: art.glow.x, top: art.glow.y, background: glow ?? art.glow.color }}
      />
      <span className="cw-art-image" style={{ left: art.image.x, top: art.image.y }}>
        <img src={art.image.src} alt="" />
      </span>
      {art.words &&
        places.map((piece, index) => (
          <span
            key={index}
            className="cw-art-word"
            style={{
              ...place(piece),
              fontSize: art.words!.size,
              lineHeight: `${piece.h}px`,
              textShadow: `0 ${art.words!.dy}px 0 ${art.words!.shadow}`,
            }}
          >
            {words?.[index]}
          </span>
        ))}
      {onMap && planet === "manners" && words && (
        <CurvedWords words={words} rtl={rtl} state={onMap} />
      )}
      {pieces.map((piece, index) => (
        <svg
          key={index}
          className="cw-art-piece"
          viewBox="0 0 44.74 45.78"
          style={{
            ...place(piece),
            transform: `translate(-50%, -50%) rotate(${PUZZLE_TURN - piece.rotation}deg)`,
          }}
        >
          <path d={PUZZLE} />
        </svg>
      ))}
    </span>
  );
}
