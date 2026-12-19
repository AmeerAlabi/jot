import type { Metadata } from "next";
import { ReportView } from "@/components/ReportView";

export const metadata: Metadata = { title: "Income record — jot" };

export default function ReportPage() {
  return <ReportView />;
}
