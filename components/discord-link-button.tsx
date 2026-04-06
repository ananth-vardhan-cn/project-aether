"use client";

import { useCallback, useState, type ReactNode } from "react";

type DiscordInviteResponse = {
  url?: string;
  error?: string;
};

type DiscordLinkButtonProps = {
  accessToken?: string | null;
  children: ReactNode;
  className?: string;
  title?: string;
  ariaLabel?: string;
};

export function DiscordLinkButton({
  accessToken,
  children,
  className,
  title,
  ariaLabel = "Join the Badger Discord",
}: DiscordLinkButtonProps) {
  const [isOpening, setIsOpening] = useState(false);

  const openDiscord = useCallback(async () => {
    if (!accessToken || isOpening) return;

    setIsOpening(true);
    try {
      const response = await fetch("/api/community/discord", {
        cache: "no-store",
        headers: { Authorization: `Bearer ${accessToken}` },
      });
      const payload = (await response.json().catch(() => null)) as
        | DiscordInviteResponse
        | null;
      const url = typeof payload?.url === "string" ? payload.url.trim() : "";
      if (!response.ok || !url) return;

      window.open(url, "_blank", "noopener,noreferrer");
    } finally {
      setIsOpening(false);
    }
  }, [accessToken, isOpening]);

  return (
    <button
      type="button"
      onClick={() => void openDiscord()}
      disabled={!accessToken || isOpening}
      aria-label={ariaLabel}
      title={title}
      className={className}
    >
      {children}
    </button>
  );
}
