import Link from "next/link";
import { Button } from "@/components/ui/Button";

export default function NotFound() {
  return (
    <div className="grid min-h-[70vh] place-items-center px-4">
      <div className="w-full max-w-md text-center">
        <p className="font-mono text-[3rem] font-semibold leading-none tracking-tight text-[var(--nx-text-subtle)]">
          404
        </p>

        <h1 className="mt-4 text-lg font-semibold text-[var(--nx-text)]">Page not found</h1>
        <p className="mt-2 text-sm leading-relaxed text-[var(--nx-text-muted)]">
          The page you are looking for does not exist or has been moved.
        </p>

        <div className="mt-6 flex items-center justify-center">
          <Link href="/">
            <Button variant="primary">Back to overview</Button>
          </Link>
        </div>
      </div>
    </div>
  );
}
