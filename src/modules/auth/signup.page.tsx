import { Radio } from "lucide-react";
import Link from "next/link";
import { AuthCompanionShowcase } from "./components/auth-companion-showcase";
import { SignupForm } from "./components/signup-form";

export default function SignupPage() {
    return (
        <div className="flex min-h-svh flex-col items-center justify-center bg-[#f6f7f9] p-4 sm:p-8">
            <div className="grid w-full max-w-4xl items-center gap-6 lg:grid-cols-12">
                <div className="hidden lg:col-span-6 lg:block">
                    <AuthCompanionShowcase />
                </div>
                <div className="flex flex-col gap-5 lg:col-span-6">
                    <Link
                        href="/"
                        className="flex items-center gap-2.5 self-center font-semibold text-slate-900 lg:self-start"
                    >
                        <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-slate-900 text-white">
                            <Radio className="h-4 w-4" />
                        </div>
                        <span>CamBuddy — CCTV AI Companion</span>
                    </Link>
                    <SignupForm />
                </div>
            </div>
        </div>
    );
}
