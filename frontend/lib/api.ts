import { supabase } from "@/lib/supabase";

export type Opportunity = {
  id: string;
  title: string;
  provider: string;
  description: string;
  category: string;
  deadline: string;
  application_url: string;
  source_url: string;
  verified: boolean;
};

const configuredApiUrl = process.env.NEXT_PUBLIC_API_URL?.trim();
const apiUrl = (configuredApiUrl || "http://localhost:8000").replace(/\/$/, "");

export async function backendAuthHeaders(): Promise<Record<string, string>> {
  if (process.env.NEXT_PUBLIC_ENABLE_DEV_AUTH === "true") {
    return { "X-Dev-User": "dev-student" };
  }
  if (!supabase) return {};
  const { data } = await supabase.auth.getSession();
  const accessToken = data.session?.access_token;
  return accessToken ? { Authorization: `Bearer ${accessToken}` } : {};
}

export async function getOpportunities(): Promise<Opportunity[]> {
  try {
    const response = await fetch(`${apiUrl}/api/v1/opportunities`, {
      headers: await backendAuthHeaders(),
      cache: "no-store",
    });
    if (!response.ok) return [];
    return (await response.json()) as Opportunity[];
  } catch {
    return [];
  }
}

export { apiUrl };
