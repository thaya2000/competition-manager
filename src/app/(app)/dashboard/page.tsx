import { getTranslations } from "next-intl/server";
import { DashboardView } from "@/components/dashboard/dashboard-view";

export async function generateMetadata() {
  return { title: (await getTranslations("dashboard"))("title") };
}

export default function DashboardPage() {
  return <DashboardView />;
}
