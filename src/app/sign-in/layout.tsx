import { redirect } from "next/navigation";

import { isLocalAuth } from "@/lib/auth/mode";

/** Local single-user mode has no sign-in flow; send visitors to the app. */
export default function AuthLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  if (isLocalAuth) redirect("/app");
  return children;
}
