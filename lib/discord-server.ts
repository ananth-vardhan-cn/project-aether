import "server-only";

const FALLBACK_DISCORD_INVITE_URL = "https://discord.gg/MfTP7FxBtf";

export function getDiscordInviteUrl() {
  const rawUrl = (
    process.env.DISCORD_INVITE_URL ||
    FALLBACK_DISCORD_INVITE_URL
  ).trim();

  try {
    const url = new URL(rawUrl);
    const hostname = url.hostname.toLowerCase();
    const isDiscordHost =
      hostname === "discord.gg" ||
      hostname === "discord.com" ||
      hostname === "www.discord.com";

    if (url.protocol !== "https:" || !isDiscordHost) return null;
    return url.toString();
  } catch {
    return null;
  }
}
