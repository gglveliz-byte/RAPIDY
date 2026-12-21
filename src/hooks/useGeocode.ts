import { useQuery } from "@tanstack/react-query";
import { geocodeAddress, type GeoCoords } from "@/lib/geocoding";

export type { GeoCoords };

export function useGeocode(address: string | null | undefined) {
  const normalized = address?.trim() ?? "";
  const query = useQuery({
    queryKey: ["geocode", normalized],
    queryFn: ({ signal }) => geocodeAddress(normalized, { signal }),
    enabled: normalized.length >= 4,
    staleTime: 24 * 60 * 60 * 1000,
    gcTime: 24 * 60 * 60 * 1000,
    retry: 1,
  });

  return {
    coords: query.data ?? null,
    loading: query.isLoading || query.isFetching,
    error: query.error as Error | null,
  };
}
