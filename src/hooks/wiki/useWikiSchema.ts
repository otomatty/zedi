import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useUser } from "@/hooks/auth/useAuth";

export interface WikiSchemaData {
  pageId: string;
  title: string;
  content: string;
}

/** ユーザーごとにキーを分ける。静的キーだとログアウト/ログイン後の再フェッチ完了まで別ユーザーのデータが見えてしまう。 */
function getWikiSchemaKey(userId: string | undefined) {
  return ["wiki-schema", userId ?? "anonymous"] as const;
}

async function fetchWikiSchema(): Promise<WikiSchemaData | null> {
  const baseUrl = import.meta.env.VITE_API_BASE_URL ?? "";
  const res = await fetch(`${baseUrl}/api/wiki-schema`, { credentials: "include" });
  if (res.status === 404) return null;
  if (!res.ok) throw new Error(`Failed to fetch wiki schema: ${res.status}`);
  return res.json() as Promise<WikiSchemaData>;
}

async function updateWikiSchema(body: {
  title?: string;
  content: string;
}): Promise<WikiSchemaData> {
  const baseUrl = import.meta.env.VITE_API_BASE_URL ?? "";
  const res = await fetch(`${baseUrl}/api/wiki-schema`, {
    method: "PUT",
    credentials: "include",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  if (!res.ok) throw new Error(`Failed to update wiki schema: ${res.status}`);
  return res.json() as Promise<WikiSchemaData>;
}

export function useWikiSchema() {
  const { user } = useUser();
  const queryClient = useQueryClient();
  const queryKey = getWikiSchemaKey(user?.id);

  const query = useQuery({
    queryKey,
    queryFn: fetchWikiSchema,
    enabled: !!user,
    staleTime: 60_000,
  });

  const mutation = useMutation({
    mutationFn: updateWikiSchema,
    onSuccess: (data) => {
      queryClient.setQueryData(queryKey, data);
    },
  });

  return {
    data: query.data ?? null,
    isLoading: query.isLoading,
    error: query.error,
    updateSchema: mutation.mutateAsync,
    isUpdating: mutation.isPending,
  };
}
