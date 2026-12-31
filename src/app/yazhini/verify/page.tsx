import { redirect } from "next/navigation";

// Verification now lives on the Clocked voice agent page; keep old links working.
export default function YazhiniVerifyRedirect() {
  redirect("/yazhini#verify");
}
