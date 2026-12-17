import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { redirect } from "next/navigation";
import { PARTICIPATION_LAYOUT } from "@/lib/participation-certificate-layout";
import { CalibrationSandboxClient } from "./CalibrationSandboxClient";

const ALLOWED_ROLES = ["SUPER_ADMIN", "MANAGER", "CS"];

export const dynamic = "force-dynamic";

export const metadata = {
  title: "Kalibrasi Sertifikat Keikutsertaan | Admin",
};

export default async function BulkCertificateCalibrationPage() {
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) {
    redirect("/login");
  }

  const role = String(session.user.role || "");
  if (!ALLOWED_ROLES.includes(role)) {
    redirect("/admin");
  }

  const initialMeta = {
    pageWidth: 567,
    pageHeight: 765,
    templateFile: "sertif-keikutsertaan.pdf",
  };

  const serializableLayout = JSON.parse(JSON.stringify(PARTICIPATION_LAYOUT));

  return (
    <div className="w-full max-w-[1440px] mx-auto min-w-0">
      <CalibrationSandboxClient
        initialLayout={serializableLayout}
        initialMeta={initialMeta}
      />
    </div>
  );
}
