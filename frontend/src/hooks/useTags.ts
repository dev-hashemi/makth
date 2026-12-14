import { useQuery } from '@tanstack/react-query';
import { useAuth } from '@/contexts/AuthContext';
import { api } from '@utils/api';
import { tagListResponseSchema } from '@/types/schemas';

const ALL_TAGS_KEY = ['tags', 'all'] as const;

export function useAllTags() {
  const { isAuthenticated } = useAuth();

  return useQuery({
    queryKey: ALL_TAGS_KEY,
    queryFn: async () => {
      const response = await api.get('/tags/all', tagListResponseSchema);
      return response.tags;
    },
    enabled: isAuthenticated,
    staleTime: 60_000,
  });
}
