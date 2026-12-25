import { redirect } from "next/navigation";
import { getSession } from "@/modules/auth/utils/auth-utils";

export default async function DashboardLayout({
    children,
}: {
    children: React.ReactNode;
}) {
    const session = await getSession();

    if (!session) {
        redirect("/login");
    }

    return <div className="min-h-screen">{children}</div>;
}
