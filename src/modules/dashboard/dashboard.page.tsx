import { redirect } from "next/navigation";
import { getCurrentUser } from "@/modules/auth/utils/auth-utils";
import { CompanionDashboard } from "@/modules/companion/components/CompanionDashboard";
import { getBootstrapData } from "@/modules/companion/services/companion.service";

export default async function DashboardPage() {
    const user = await getCurrentUser();
    if (!user) {
        redirect("/login");
    }

    const bootstrap = await getBootstrapData(user.id);

    return (
        <CompanionDashboard
            user={user}
            initialProviders={bootstrap.providers}
            initialDevices={bootstrap.devices}
            initialLogs={bootstrap.logs}
        />
    );
}
