import Link from "next/link";
import { Trophy } from "lucide-react";
import { getTranslations } from "next-intl/server";
import { redirect } from "next/navigation";
import { currentUser } from "@/lib/auth/session";
import { LoginForm } from "./login-form";

export default async function LoginPage() {
  if (await currentUser()) redirect("/dashboard");
  const t = await getTranslations("common");
  return (
    <main className="h-app flex items-center justify-center overflow-y-auto bg-[radial-gradient(1200px_600px_at_50%_-10%,color-mix(in_oklab,var(--primary)_14%,transparent),transparent)] px-4 pt-safe">
      <div className="animate-in w-full max-w-[400px]">
        <div className="mb-8 flex flex-col items-center text-center">
          <span className="mb-4 flex size-14 items-center justify-center rounded-[16px] bg-primary text-primary-fg shadow-md"><Trophy className="size-7" aria-hidden /></span>
          <h1 className="text-3xl font-semibold">{t("login.title")}</h1>
          <p className="mt-1.5 text-muted">{t("login.subtitle")}</p>
        </div>
        <div className="rounded-[16px] border border-border bg-card p-6 shadow-md sm:p-8">
          <LoginForm />
        </div>
        <p className="mt-6 text-center text-sm">
          <Link href="/judge" className="font-medium text-primary underline-offset-4 hover:underline">{t("login.judges")}</Link>
        </p>
      </div>
    </main>
  );
}
