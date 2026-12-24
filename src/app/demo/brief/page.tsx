import { PublicBriefView } from "@/app/brief/[shareToken]/public-brief-view";

import { demoBriefData } from "../_data";

// Rendered per request so the demo's timestamps stay current.
export const dynamic = "force-dynamic";

export default function DemoBriefPage() {
  return <PublicBriefView data={demoBriefData()} isDemo />;
}
