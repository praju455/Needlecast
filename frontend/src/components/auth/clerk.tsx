"use client";

import { ClerkProvider, Show, SignInButton, useAuth, UserButton } from "@clerk/react";
import { useEffect, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { setSignedInUser } from "@/lib/audit";

const publishableKey = process.env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY;

/** Without a key the dashboard works as before and shows no sign-in. */
export const clerkEnabled = Boolean(publishableKey);

function TokenBridge() {
  const { isSignedIn, userId, getToken } = useAuth();
  useEffect(() => {
    setSignedInUser(isSignedIn && userId ? { userId, getToken: () => getToken() } : undefined);
  }, [isSignedIn, userId, getToken]);
  return null;
}

export function ClerkSession({ children }: { children: ReactNode }) {
  if (!publishableKey) return children;
  return (
    <ClerkProvider publishableKey={publishableKey}>
      <TokenBridge />
      {children}
    </ClerkProvider>
  );
}

export function ClerkAccount() {
  if (!clerkEnabled) return null;
  return (
    <>
      <Show when="signed-out">
        <SignInButton mode="modal">
          <Button size="sm" variant="secondary">Sign in</Button>
        </SignInButton>
      </Show>
      <Show when="signed-in">
        <UserButton />
      </Show>
    </>
  );
}
