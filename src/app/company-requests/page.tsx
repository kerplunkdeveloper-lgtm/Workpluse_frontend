import { redirect } from "next/navigation";

// Company requests live inside Support. Keep this address working for old links and notifications.
export default function CompanyRequestsRedirect() {
  redirect("/support?tab=requests");
}
