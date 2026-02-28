export type ImageRatio = "portrait" | "landscape" | "square";

export type ImageAsset = {
  id: string;
  title: string;
  src: string;
  tags: string[];
  ratio: ImageRatio;
  familyKey?: string;
  createdAt: string;
  popularity: number;
  owner: "market" | "me";
  width?: number;
  height?: number;
};

export type ImageVariant = {
  id: string;
  src: string;
  ratio: ImageRatio;
  width?: number;
  height?: number;
};

export type ImageSet = {
  id: string;
  title: string;
  description?: string;
  tags: string[];
  createdAt: string;
  popularity: number;
  owner: "market" | "me";
  variants: ImageVariant[];
};

export const imageAssets: ImageAsset[] = [
  {
    id: "neon-phone",
    title: "Neon Phone",
    src: "https://images.unsplash.com/photo-1518770660439-4636190af475?q=80&w=1200&auto=format&fit=crop",
    tags: ["abstract", "mockup", "neon", "tech"],
    ratio: "portrait",
    createdAt: "2025-01-15T10:12:00.000Z",
    popularity: 92,
    owner: "market",
    width: 900,
    height: 1350,
  },
  {
    id: "holo-bars",
    title: "Holo Bars",
    src: "https://images.unsplash.com/photo-1520975693411-2ca6f2a2f85f?q=80&w=1600&auto=format&fit=crop",
    tags: ["abstract", "waves", "gradient"],
    ratio: "landscape",
    createdAt: "2025-02-04T14:22:00.000Z",
    popularity: 81,
    owner: "market",
    width: 1600,
    height: 900,
  },
  {
    id: "ember-ring",
    title: "Ember Ring",
    src: "https://images.unsplash.com/photo-1545239351-1141bd82e8a6?q=80&w=1400&auto=format&fit=crop",
    tags: ["3d render", "sci-fi", "circle"],
    ratio: "portrait",
    createdAt: "2025-02-12T08:40:00.000Z",
    popularity: 95,
    owner: "market",
    width: 1100,
    height: 1500,
  },
  {
    id: "chrome-n",
    title: "Chrome N",
    src: "https://images.unsplash.com/photo-1523961131990-5ea7c61b2107?q=80&w=1200&auto=format&fit=crop",
    tags: ["logo", "type", "metal"],
    ratio: "square",
    createdAt: "2025-02-20T18:05:00.000Z",
    popularity: 67,
    owner: "market",
    width: 1200,
    height: 1200,
  },
  {
    id: "gold-pie",
    title: "Gold Slice",
    src: "https://images.unsplash.com/photo-1519681393784-d120267933ba?q=80&w=1400&auto=format&fit=crop",
    tags: ["finance", "3d render", "business"],
    ratio: "portrait",
    createdAt: "2025-03-01T09:14:00.000Z",
    popularity: 88,
    owner: "market",
    width: 1100,
    height: 1400,
  },
  {
    id: "soft-hills",
    title: "Soft Hills",
    src: "https://images.unsplash.com/photo-1501785888041-af3ef285b470?q=80&w=1500&auto=format&fit=crop",
    tags: ["landscape", "gradient", "abstract"],
    ratio: "landscape",
    createdAt: "2025-03-05T12:45:00.000Z",
    popularity: 72,
    owner: "market",
    width: 1500,
    height: 900,
  },
  {
    id: "cosmic-flow",
    title: "Cosmic Flow",
    src: "https://images.unsplash.com/photo-1441974231531-c6227db76b6e?q=80&w=1600&auto=format&fit=crop",
    tags: ["abstract", "waves", "motion"],
    ratio: "portrait",
    createdAt: "2025-03-12T11:07:00.000Z",
    popularity: 94,
    owner: "market",
    width: 1200,
    height: 1700,
  },
  {
    id: "desert-sunset",
    title: "Desert Light",
    src: "https://images.unsplash.com/photo-1500534314209-a25ddb2bd429?q=80&w=1400&auto=format&fit=crop",
    tags: ["landscape", "sunset", "nature"],
    ratio: "landscape",
    createdAt: "2025-03-16T16:20:00.000Z",
    popularity: 61,
    owner: "market",
    width: 1400,
    height: 820,
  },
  {
    id: "macro-fruit",
    title: "Macro Citrus",
    src: "https://images.unsplash.com/photo-1502741338009-cac2772e18bc?q=80&w=1200&auto=format&fit=crop",
    tags: ["macro", "food", "color"],
    ratio: "square",
    createdAt: "2025-03-22T09:50:00.000Z",
    popularity: 77,
    owner: "market",
    width: 1200,
    height: 1200,
  },
  {
    id: "glow-card",
    title: "UI Glow",
    src: "https://images.unsplash.com/photo-1487058792275-0ad4aaf24ca7?q=80&w=1600&auto=format&fit=crop",
    tags: ["ui", "dashboard", "tech"],
    ratio: "landscape",
    createdAt: "2025-03-26T20:12:00.000Z",
    popularity: 83,
    owner: "market",
    width: 1600,
    height: 900,
  },
  {
    id: "light-ribbon",
    title: "Light Ribbon",
    src: "https://images.unsplash.com/photo-1487412720507-e7ab37603c6f?q=80&w=1200&auto=format&fit=crop",
    tags: ["abstract", "light", "motion"],
    ratio: "portrait",
    createdAt: "2025-03-30T13:33:00.000Z",
    popularity: 69,
    owner: "market",
    width: 1100,
    height: 1500,
  },
  {
    id: "blue-orbit",
    title: "Blue Orbit",
    src: "https://images.unsplash.com/photo-1451187580459-43490279c0fa?q=80&w=1600&auto=format&fit=crop",
    tags: ["abstract", "waves", "sci-fi"],
    ratio: "portrait",
    createdAt: "2025-04-05T07:58:00.000Z",
    popularity: 86,
    owner: "market",
    width: 1300,
    height: 1750,
  },
  {
    id: "violet-tablet",
    title: "Violet Tablet",
    src: "https://images.unsplash.com/photo-1487058792275-0ad4aaf24ca7?q=80&w=1400&auto=format&fit=crop&sat=30",
    tags: ["mockup", "device", "business"],
    ratio: "landscape",
    createdAt: "2025-04-10T18:10:00.000Z",
    popularity: 58,
    owner: "market",
    width: 1400,
    height: 860,
  },
  {
    id: "graph-glow",
    title: "Graph Glow",
    src: "https://images.unsplash.com/photo-1498050108023-c5249f4df085?q=80&w=1600&auto=format&fit=crop",
    tags: ["finance", "dashboard", "analytics"],
    ratio: "landscape",
    createdAt: "2025-04-14T21:40:00.000Z",
    popularity: 91,
    owner: "market",
    width: 1600,
    height: 900,
  },
  {
    id: "tide-loop",
    title: "Tide Loop",
    src: "https://images.unsplash.com/photo-1471879832106-c7ab9e0cee23?q=80&w=1300&auto=format&fit=crop",
    tags: ["abstract", "3d render", "loops"],
    ratio: "square",
    createdAt: "2025-04-20T11:20:00.000Z",
    popularity: 73,
    owner: "market",
    width: 1300,
    height: 1300,
  },
  {
    id: "signal-plate",
    title: "Signal Plate",
    src: "https://images.unsplash.com/photo-1461749280684-dccba630e2f6?q=80&w=1600&auto=format&fit=crop",
    tags: ["icon", "hardware", "tech"],
    ratio: "landscape",
    createdAt: "2025-04-26T09:05:00.000Z",
    popularity: 66,
    owner: "market",
    width: 1600,
    height: 900,
  },
];

export const imageSets: ImageSet[] = imageAssets.map((asset) => ({
  id: asset.id,
  title: asset.title,
  tags: asset.tags,
  createdAt: asset.createdAt,
  popularity: asset.popularity,
  owner: asset.owner,
  variants: [
    {
      id: asset.id,
      src: asset.src,
      ratio: asset.ratio,
      width: asset.width,
      height: asset.height,
    },
  ],
}));
