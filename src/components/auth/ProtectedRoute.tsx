import { useAuth } from "@/hooks/auth/useAuth";
import { Navigate, useLocation } from "react-router-dom";
import { ReactNode } from "react";

interface ProtectedRouteProps {
  children: ReactNode;
  fallback?: ReactNode;
}

export function ProtectedRoute({ children, fallback }: ProtectedRouteProps) {
  const { isSignedIn, isLoaded } = useAuth();
  const location = useLocation();

  // Show loading state while Clerk is initializing
  if (!isLoaded) {
    return (
      fallback ?? (
        <div className="flex h-screen items-center justify-center">
          <div className="border-primary h-8 w-8 animate-spin rounded-full border-b-2" />
        </div>
      )
    );
  }

  // Redirect to sign-in page if not signed in.
  // 未ログインならサインインへ。`returnTo` クエリで元 URL を保持し、
  // クリップ URL のような付随クエリも復帰できるようにする。
  if (!isSignedIn) {
    const returnTo = `${location.pathname}${location.search}${location.hash}`;
    const signInTarget =
      returnTo && returnTo !== "/"
        ? `/sign-in?${new URLSearchParams({ returnTo }).toString()}`
        : "/sign-in";
    return <Navigate to={signInTarget} state={{ from: location }} replace />;
  }

  return <>{children}</>;
}

interface AuthGateProps {
  signedIn: ReactNode;
  signedOut: ReactNode;
  loading?: ReactNode;
}

export function AuthGate({ signedIn, signedOut, loading }: AuthGateProps) {
  const { isSignedIn, isLoaded } = useAuth();

  if (!isLoaded) {
    return (
      loading ?? (
        <div className="flex h-screen items-center justify-center">
          <div className="border-primary h-8 w-8 animate-spin rounded-full border-b-2" />
        </div>
      )
    );
  }

  return <>{isSignedIn ? signedIn : signedOut}</>;
}
