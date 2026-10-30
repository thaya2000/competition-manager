import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { PrintButton } from "@/components/certificates/print-button";
import { can } from "@/lib/auth/permissions";
import { currentUser } from "@/lib/auth/session";
import { db } from "@/lib/db";
import { verifyPrintToken } from "@/lib/pdf/token";
import { renderCertificates } from "@/server/services/certificateRender";

export const metadata: Metadata = { title: "Certificates", robots: { index: false } };

/** Print view of one batch: every certificate on its own page. Staff session or a signed print token. */
export default async function PrintBatchPage({ params, searchParams }: { params: Promise<{ batchId: string }>; searchParams: Promise<{ token?: string; bare?: string }> }) {
  const [{ batchId }, user, sp] = await Promise.all([params, currentUser(), searchParams]);
  // Headless Chromium carries a short-lived signed token instead of a session cookie.
  const tokenOk = await verifyPrintToken(sp.token, `/print/certificates/${batchId}`);
  if (!tokenOk && !can(user, "certificates.manage")) notFound();
  const t = await getTranslations("certificates.print");
  const ids = (await db.certificate.findMany({ where: { batchId }, select: { id: true }, orderBy: { serial: "asc" } })).map((c) => c.id);
  if (ids.length === 0) notFound();
  const { bodies, css, spec } = await renderCertificates(ids);
  const landscape = spec.orientation !== "portrait";
  const size = `${spec.pageSize.toUpperCase() === "LETTER" ? "letter" : spec.pageSize.toUpperCase()} ${landscape ? "landscape" : "portrait"}`;

  return (
    <>
      <style>{`@page{size:${size};margin:0}html,body{margin:0;background:#e9eaf2}.cm-page{overflow:hidden;background:#fff;margin:0 auto 16px}.cm-page+.cm-page{break-before:page}@media print{html,body{background:#fff}.cm-page{margin:0}.no-print{display:none!important}}${css}`}</style>
      {!sp.bare && <div className="no-print sticky top-0 z-10 flex flex-wrap items-center justify-between gap-3 border-b border-border bg-card px-4 py-3">
        <p className="text-sm text-muted">{t("hint")}</p>
        <PrintButton label={t("print")} />
      </div>}
      {bodies.map((b) => (
        <section key={b.id} className="cm-page" lang={b.lang} dangerouslySetInnerHTML={{ __html: b.html }} />
      ))}
    </>
  );
}
