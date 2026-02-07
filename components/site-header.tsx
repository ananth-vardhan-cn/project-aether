"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { ApiKeysModal } from "@/aether/components/ApiKeysModal";
import { AuthModal } from "@/aether/components/AuthModal";
import { Logo } from "@/aether/components/ui/Logo";
import { Icons } from "@/aether/components/ui/Icons";
import { useAuth } from "@/aether/hooks/useAuth";
import { siteConfig } from "@/lib/site-config";
import { ThemeToggle } from "@/components/theme-toggle";
import { ThemePicker } from "@/components/theme-picker";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";

export function SiteHeader() {
  const pathname = usePathname();
  const isStudioPage = pathname.startsWith("/studio");
  const isSharePage = pathname.startsWith("/share");

  const {
    user,
    profile,
    signIn,
    signUp,
    signInWithGoogle,
    signOut,
  } = useAuth();
  const [showAuthModal, setShowAuthModal] = useState(false);
  const [showApiKeysModal, setShowApiKeysModal] = useState(false);
  const [showProfileMenu, setShowProfileMenu] = useState(false);
  const profileRef = useRef<HTMLDivElement>(null);
  
  // Start as true if on studio page (assume landing until told otherwise)
  const [isStudioLanding, setIsStudioLanding] = useState(isStudioPage);
  
  // Listen for studio view state changes
  useEffect(() => {
    if (!isStudioPage) return;
    
    type StudioViewStateDetail = { viewState?: string };

    const handleViewStateChange: EventListener = (event) => {
      const custom = event as CustomEvent<StudioViewStateDetail>;
      const viewState = custom.detail?.viewState;
      setIsStudioLanding(viewState === "LANDING");
    };
    
    // Request current state from Aether
    window.dispatchEvent(new CustomEvent("studio:requestViewState"));
    
    window.addEventListener("studio:viewStateChange", handleViewStateChange);
    
    return () => {
      window.removeEventListener("studio:viewStateChange", handleViewStateChange);
    };
  }, [isStudioPage]);

  useEffect(() => {
    if (!showProfileMenu) return;

    const handleClickOutside = (event: MouseEvent) => {
      const target = event.target as HTMLElement | null;
      if (!target) return;
      if (profileRef.current && profileRef.current.contains(target)) return;
      // Allow interacting with Radix popovers/menus opened from inside the profile menu (they render in a portal).
      if (target.closest?.('[data-radix-popper-content-wrapper]')) return;
      if (target.closest?.('[data-radix-portal]')) return;
      setShowProfileMenu(false);
    };

    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, [showProfileMenu]);
  
  // Hide header on studio pages except landing
  if (isStudioPage && !isStudioLanding) return null;
  if (isSharePage) return null;
  
  return (
    <>
      <AuthModal
        isOpen={showAuthModal}
        onClose={() => setShowAuthModal(false)}
        onSignIn={signIn}
        onSignUp={signUp}
        onGoogleSignIn={signInWithGoogle}
      />
      <ApiKeysModal
        isOpen={showApiKeysModal}
        onClose={() => setShowApiKeysModal(false)}
      />
      <header className="bg-background/80 supports-[backdrop-filter]:bg-background/60 sticky top-0 z-50 border-b backdrop-blur">
        <div className="mx-auto flex h-16 w-full max-w-[1200px] items-center justify-between px-4 sm:px-6">
          <Link href="/" className="flex items-center gap-2">
            <span className="flex h-8 w-8 items-center justify-center">
              <Logo className="h-6 w-6" />
            </span>
            <span className="text-foreground text-sm font-semibold tracking-tight">
              Aether
            </span>
            <Badge variant="secondary" className="rounded-full text-[10px]">
              Beta
            </Badge>
          </Link>
          <nav className="hidden items-center gap-6 text-sm font-medium md:flex">
            {siteConfig.nav.map((item) => (
              <Link
                key={item.href}
                href={item.href}
                className="text-muted-foreground transition-colors hover:text-foreground"
              >
                {item.title}
              </Link>
            ))}
          </nav>
          <div className="flex items-center gap-3">
            <ThemeToggle />
            <div ref={profileRef} className="relative">
              <Button
                type="button"
                onClick={() => {
                  if (user) {
                    setShowProfileMenu((prev) => !prev);
                  } else {
                    setShowAuthModal(true);
                  }
                }}
                variant="ghost"
                size="icon"
                className="rounded-full"
                title={user ? user.email || "Profile" : "Sign In"}
              >
                {user ? (
                  profile?.avatarUrl ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={profile.avatarUrl}
                      alt="Profile"
                      className="h-8 w-8 rounded-full object-cover"
                      referrerPolicy="no-referrer"
                      loading="lazy"
                    />
                  ) : (
                    <span className="bg-muted text-foreground flex h-8 w-8 items-center justify-center rounded-full text-xs font-semibold">
                      {user.email?.charAt(0).toUpperCase() || "U"}
                    </span>
                  )
                ) : (
                  <Icons.User size={18} />
                )}
              </Button>

              {showProfileMenu && user && (
                <div className="bg-popover text-popover-foreground absolute right-0 mt-2 w-56 overflow-hidden rounded-md border shadow-md">
                  <div className="border-b px-4 py-3">
                    <p className="text-xs font-medium truncate">
                      {user.email}
                    </p>
                    <p className="text-muted-foreground mt-0.5 text-[10px]">Cloud synced</p>
                  </div>
                  <div className="border-b px-4 py-3">
                    <p className="text-[10px] uppercase tracking-wide text-muted-foreground">Theme</p>
                    <div className="mt-2">
                      <ThemePicker />
                    </div>
                  </div>
                  <button
                    onClick={() => {
                      setShowProfileMenu(false);
                      setShowApiKeysModal(true);
                    }}
                    className="hover:bg-accent hover:text-accent-foreground flex w-full items-center gap-3 px-4 py-3 text-xs font-medium transition-colors"
                  >
                    <Icons.Key size={14} />
                    API Keys
                  </button>
                  <button
                    onClick={async () => {
                      await signOut();
                      setShowProfileMenu(false);
                    }}
                    className="text-muted-foreground hover:bg-accent hover:text-destructive w-full px-4 py-3 text-left text-xs font-medium transition-colors"
                  >
                    Sign Out
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>
        <div className="border-t md:hidden">
          <nav className="text-muted-foreground flex gap-3 overflow-x-auto px-4 py-3 text-sm font-medium">
            {siteConfig.nav.map((item) => (
              <Link key={item.href} href={item.href} className="shrink-0">
                {item.title}
              </Link>
            ))}
          </nav>
        </div>
      </header>
    </>
  );
}
