export const siteConfig = {
  name: "Badger",
  description:
    "Generate and ship deployable HTML apps, plus curated image packs and template uploads.",
  url: process.env.NEXT_PUBLIC_SITE_URL ?? "http://localhost:3000",
  supportEmail: "ananthraju01@protonmail.com",
  discordUrl: "https://discord.gg/MfTP7FxBtf",
  nav: [
    { title: "Build", href: "/studio" },
    { title: "Images", href: "/images" },
    { title: "Templates", href: "/marketplace" },
    { title: "Components", href: "/components" },
    { title: "Pricing", href: "/pricing" },
  ],
};
