import { StatusScreen } from "@/components/status-screen";

/** Shown to clients who open an invalid or revoked review link. */
export default function BriefNotFound() {
  return (
    <StatusScreen
      title="This link isn't available"
      message="The review link is invalid or has been revoked. Ask the person who shared it to send you a new one."
    />
  );
}
