import { useQuery } from '@tanstack/react-query';
import { previewExamplesResponseSchema } from '@vact/contracts';

export function PreviewExamples() {
  const examples = useQuery({
    queryKey: ['preview-examples'],
    queryFn: async ({ signal }) => {
      const response = await fetch('/api/v1/preview/examples', { signal });
      if (!response.ok) {
        throw new Error('Unable to load preview examples');
      }
      return previewExamplesResponseSchema.parse(await response.json()).items;
    },
    retry: false,
    refetchOnWindowFocus: false,
    staleTime: 60_000,
  });

  return (
    <section aria-labelledby="preview-examples-heading">
      <h2 id="preview-examples-heading">Dữ liệu minh họa</h2>
      {examples.isPending && <p role="status">Đang tải dữ liệu…</p>}
      {examples.isError && (
        <>
          <p role="alert">Không tải được dữ liệu minh họa.</p>
          <button
            type="button"
            disabled={examples.isFetching}
            onClick={() => void examples.refetch()}
          >
            Thử lại
          </button>
        </>
      )}
      {examples.isSuccess && examples.data.length === 0 && (
        <p>Chưa có dữ liệu minh họa.</p>
      )}
      {examples.isSuccess && examples.data.length > 0 && (
        <ul>
          {examples.data.map((example) => (
            <li key={example.id}>{example.title}</li>
          ))}
        </ul>
      )}
    </section>
  );
}
