import { NextResponse } from "next/server";
import { getCurrentUser } from "@/modules/auth/utils/auth-utils";
import { getBootstrapData } from "@/modules/companion/services/companion.service";

export async function GET() {
    const user = await getCurrentUser();
    if (!user) {
        return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const data = await getBootstrapData(user.id);
    return NextResponse.json({ user, ...data });
}
