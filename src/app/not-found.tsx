import Link from "next/link";

import { StatusScreen } from "@/components/status-screen";
import { buttonVariants } from "@/components/ui/button";

export default function NotFound() {
  return (
    <StatusScreen
      title="Page not found"
      message="The page you're looking for doesn't exist or has moved."
    >
      <Link
        href="/"
        className={buttonVariants({ variant: "secondary", size: "md" })}
      >
        Back to home
      </Link>
    </StatusScreen>
  );
}
