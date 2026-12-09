import Link from "next/link";
import { Button } from "@/components/ui/Button";
import { getCopy } from "@/lib/i18n/copy";

export default async function NotFound() {
  const { t } = await getCopy();
  return (
    <div className="grid min-h-[70vh] place-items-center px-4">
      <div className="w-full max-w-md text-center">
        <p className="font-mono text-[3rem] font-semibold leading-none tracking-tight text-[var(--nx-text-subtle)]">
          404
        </p>

        <h1 className="mt-4 text-lg font-semibold text-[var(--nx-text)]">{t("error.notFound.title")}</h1>
        <p className="mt-2 text-sm leading-relaxed text-[var(--nx-text-muted)]">
          {t("error.notFound.description")}
        </p>

        <div className="mt-6 flex items-center justify-center">
          <Link href="/">
            <Button variant="primary">{t("error.notFound.action")}</Button>
          </Link>
        </div>
      </div>
    </div>
  );
}
