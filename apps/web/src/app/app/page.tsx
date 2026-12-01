import { redirect } from "next/navigation";
import { requireUser } from "@/server/auth/current";
import { listUserOrganizations } from "@/server/tenancy/access";

/** Post-login landing: route to the user's first (personal) workspace. */
export default async function AppEntry({ searchParams }: { searchParams: Promise<{ welcome?: string }> }) {
  const user = await requireUser();
  const [org] = await listUserOrganizations(user.id);
  if (!org) throw new Error("User has no workspace");
  const { welcome } = await searchParams;
  redirect(`/w/${org.slug}${welcome ? "?welcome=1" : ""}`);
}
