import { Suspense } from "react";
import { LoginForm } from "@/components/auth/LoginForm";
import { Skeleton } from "@/components/ui/Skeleton";

export const dynamic = "force-dynamic";

/**
 * The login page sits outside the application shell, so it renders its own
 * centred layout.
 */
export default function LoginPage() {
  return (
    <div className="grid min-h-screen place-items-center bg-[var(--nx-bg)] px-4">
      <Suspense
        fallback={
          <div className="w-full max-w-sm space-y-4">
            <Skeleton variant="title" width="60%" />
            <Skeleton className="h-10" />
            <Skeleton className="h-10" />
          </div>
        }
      >
        <LoginForm />
      </Suspense>
    </div>
  );
}
