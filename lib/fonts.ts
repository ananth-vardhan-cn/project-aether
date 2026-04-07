import { DM_Mono, Geist, Geist_Mono, Inter, Playfair_Display, Syne } from "next/font/google";
import localFont from "next/font/local";

const fontSans = Geist({
  subsets: ["latin"],
  variable: "--font-sans",
});

const fontMono = Geist_Mono({
  subsets: ["latin"],
  variable: "--font-mono",
  weight: ["400"],
});

const fontInter = Inter({
  subsets: ["latin"],
  variable: "--font-inter",
});

const fontWaldenburg = localFont({
  src: [
    {
      path: "../public/fonts/waldenburg/Waldenburg-Regular.woff2",
      weight: "400",
    },
    {
      path: "../public/fonts/waldenburg/Waldenburg-Bold.woff2",
      weight: "700",
    },
  ],
  variable: "--font-waldenburg",
});

const fontWaldenburgHF = localFont({
  src: [
    {
      path: "../public/fonts/waldenburg-semi-condensed/Waldenburg-Bold-SemiCondensed.woff2",
      weight: "700",
    },
  ],
  variable: "--font-waldenburg-ht",
  weight: "700",
});

const fontFlaviotte = localFont({
  src: [
    {
      path: "../public/fonts/flaviotte/Flaviotte.woff2",
      weight: "400",
    },
  ],
  variable: "--font-flaviotte",
  weight: "400",
});

const fontDisplay = Playfair_Display({
  subsets: ["latin"],
  variable: "--font-display",
  weight: ["700", "900"],
  style: ["normal", "italic"],
});

const fontUi = Syne({
  subsets: ["latin"],
  variable: "--font-ui",
  weight: ["400", "500", "600", "700"],
});

const fontMeta = DM_Mono({
  subsets: ["latin"],
  variable: "--font-meta",
  weight: ["400"],
});

export const fontVariables = [
  fontSans.variable,
  fontMono.variable,
  fontInter.variable,
  fontWaldenburg.variable,
  fontWaldenburgHF.variable,
  fontFlaviotte.variable,
  fontDisplay.variable,
  fontUi.variable,
  fontMeta.variable,
].join(" ");
