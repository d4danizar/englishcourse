import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { redirect } from "next/navigation";
import { BulkCertificatesClient } from "./BulkCertificatesClient";

const ALLOWED_ROLES = ["SUPER_ADMIN", "MANAGER", "CS"];

export const dynamic = "force-dynamic";

export const metadata = {
  title: "Bulk Sertifikat (ZIP) | Admin",
};

export default async function BulkCertificatesPage() {
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) {
    redirect("/login");
  }

  const role = String(session.user.role || "");
  if (!ALLOWED_ROLES.includes(role)) {
    redirect("/admin");
  }

  return (
    <div className="w-full max-w-[1440px] mx-auto min-w-0">
      <BulkCertificatesClient />
    </div>
  );
}
