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
  coverVariantId?: string;
  variants: ImageVariant[];
};

export const imageAssets: ImageAsset[] = [];

export const imageSets: ImageSet[] = [];
