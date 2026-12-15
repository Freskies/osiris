import { useInfiniteQuery, type QueryKey } from "@tanstack/react-query";

export function useListPages<Page extends { total: number; items: unknown[] }> (
	queryKey: QueryKey,
	fetchPage: (offset: number) => Promise<Page>,
	enabled = true,
) {
	const query = useInfiniteQuery({
		queryKey,
		initialPageParam: 0,
		queryFn: ({ pageParam }) => fetchPage(pageParam),
		getNextPageParam: (last, _, offset) => {
			const next = offset + last.items.length;
			return last.items.length && next < last.total ? next : undefined;
		},
		enabled,
		retry: false,
		gcTime: 0,
	});
	const data = query.data?.pages[0];
	const rows = query.data?.pages.flatMap((page) => page.items as Page["items"][number][]) ?? [];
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
