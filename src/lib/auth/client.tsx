"use client";

/**
 * Client-side auth facade. Components use these hooks instead of importing
 * Clerk directly, so the app also runs in local single-user mode
 * (NEXT_PUBLIC_AUTH_MODE=local) where no ClerkProvider exists.
 *
 * The mode is a build-time constant, so picking an implementation at module
 * scope keeps hook order stable.
 */

import { useClerk, useUser } from "@clerk/nextjs";
import { usePathname } from "next/navigation";
import { useEffect } from "react";

import { isLocalAuth, LOCAL_USER } from "./mode";

export type CurrentUser = {
  displayName: string;
  initials: string;
  email: string;
  imageUrl: string | null;
};

function initialsFor(name: string, email: string) {
  const fromName = name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0])
    .join("");
  return (fromName || email[0] || "?").toUpperCase();
}

function useClerkCurrentUser(): {
  isLoaded: boolean;
  user: CurrentUser | null;
} {
  const { isLoaded, user } = useUser();
  if (!user) return { isLoaded, user: null };
  const displayName =
    [user.firstName, user.lastName].filter(Boolean).join(" ") || "User";
  const email =
    user.primaryEmailAddress?.emailAddress ??
    user.emailAddresses[0]?.emailAddress ??
    "";
  return {
    isLoaded,
    user: {
      displayName,
      email,
      initials: initialsFor(
        [user.firstName, user.lastName].filter(Boolean).join(" "),
        email,
      ),
      imageUrl: user.imageUrl ?? null,
    },
  };
}

const LOCAL_CURRENT_USER: CurrentUser = {
  displayName: LOCAL_USER.name,
  email: LOCAL_USER.email,
  initials: initialsFor(LOCAL_USER.name, LOCAL_USER.email),
  imageUrl: LOCAL_USER.imageUrl,
};

function useLocalCurrentUser() {
  return { isLoaded: true, user: LOCAL_CURRENT_USER };
}

export const useCurrentUser = isLocalAuth
  ? useLocalCurrentUser
  : useClerkCurrentUser;

export type AuthActions = {
  /** null when the mode has no sign-out (local). */
  signOut: (() => Promise<void>) | null;
  /** null when there is no hosted account page (local). */
  openAccount: (() => void) | null;
};

function useClerkAuthActions(): AuthActions {
  const { signOut, openUserProfile } = useClerk();
  return {
    signOut: async () => {
      await signOut();
    },
    openAccount: () => openUserProfile(),
  };
}

function useLocalAuthActions(): AuthActions {
  return { signOut: null, openAccount: null };
}

export const useAuthActions = isLocalAuth
  ? useLocalAuthActions
  : useClerkAuthActions;

/** Closes Clerk modals on navigation (no-op in local mode). */
function ClerkModalGuard() {
  const { closeUserProfile, closeSignIn, closeSignUp } = useClerk();
  const pathname = usePathname();

  useEffect(() => {
    closeUserProfile();
    closeSignIn();
    closeSignUp();
  }, [pathname, closeUserProfile, closeSignIn, closeSignUp]);

  return null;
}

export function AuthModalGuard() {
  return isLocalAuth ? null : <ClerkModalGuard />;
}
