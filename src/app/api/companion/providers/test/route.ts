import { NextResponse } from "next/server";
import { getCurrentUser } from "@/modules/auth/utils/auth-utils";
import { testAiProvider } from "@/modules/companion/services/ai-provider.service";
import { getRawProviderById } from "@/modules/companion/services/companion.service";

export async function POST(request: Request) {
    const user = await getCurrentUser();
    if (!user) {
        return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const body = (await request.json()) as {
        providerId?: string;
        overrideApiKey?: string;
        overrideBaseUrl?: string;
        overrideModel?: string;
    };

    if (!body.providerId) {
        return NextResponse.json(
            { error: "providerId is required" },
            { status: 400 },
        );
    }

    const provider = await getRawProviderById(user.id, body.providerId);
    if (!provider) {
        return NextResponse.json(
            { error: "Provider not found" },
            { status: 404 },
        );
    }

    const effective = {
        ...provider,
        apiKey: body.overrideApiKey?.trim() || provider.apiKey,
        baseUrl: body.overrideBaseUrl?.trim() || provider.baseUrl,
        model: body.overrideModel?.trim() || provider.model,
    };

    const result = await testAiProvider(effective);
    return NextResponse.json(result);
}
