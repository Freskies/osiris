import { useInfiniteQuery, type QueryKey } from "@tanstack/react-query";

export type Position = { offset: number; after?: string };

export function useListPages<Page extends { total: number | null; items: unknown[]; nextCursor?: string | null }> (
	queryKey: QueryKey,
	fetchPage: (position: Position, signal: AbortSignal) => Promise<Page>,
	rowKey: (row: Page["items"][number]) => string,
	enabled = true,
) {
	const query = useInfiniteQuery({
		queryKey,
		initialPageParam: { offset: 0 } as Position,
		queryFn: ({ pageParam, signal }) => fetchPage(pageParam, signal),
		getNextPageParam: (last, _, position): Position | undefined => {
			const offset = position.offset + last.items.length;
			if ("nextCursor" in last) return last.nextCursor == null ? undefined : { offset, after: last.nextCursor };
			return last.items.length && offset < (last.total ?? 0) ? { offset } : undefined;
		},
		enabled,
		retry: false,
		gcTime: 0,
	});
	const data = query.data?.pages[0];
	const seen = new Set<string>();
	const rows = (query.data?.pages.flatMap((page) => page.items as Page["items"][number][]) ?? []).filter((row) => {
		const key = rowKey(row);
		if (seen.has(key)) return false;
		seen.add(key);
		return true;
	});
	const remote = {
		total: data?.total ?? 0,
		busy: query.isFetching,
		loadMore: query.hasNextPage && !query.isFetching && !query.isError
			? () => void query.fetchNextPage({ cancelRefetch: false })
			: undefined,
	};
	const retry = query.isError
		? () => query.isFetchNextPageError ? void query.fetchNextPage() : void query.refetch()
		: undefined;
	return { data, rows, remote, retry, refetch: query.refetch };
}
