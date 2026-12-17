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

const apiUrl = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:8000";

export async function getOpportunities(): Promise<Opportunity[]> {
  try {
    const response = await fetch(`${apiUrl}/api/v1/opportunities`, {
      headers:
        process.env.NEXT_PUBLIC_ENABLE_DEV_AUTH === "true"
          ? { "X-Dev-User": "dev-student" }
          : {},
      cache: "no-store",
    });
    if (!response.ok) return [];
    return (await response.json()) as Opportunity[];
  } catch {
    return [];
  }
}

export { apiUrl };
