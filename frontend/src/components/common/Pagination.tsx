export interface PaginationProps {
  page: number;
  limit: number;
  total: number;
  onPageChange: (page: number) => void;
  itemLabel?: string;
  pageSizeOptions?: number[];
  onLimitChange?: (limit: number) => void;
}

export function Pagination({
  page,
  limit,
  total,
  onPageChange,
  itemLabel = 'baris',
  pageSizeOptions,
  onLimitChange,
}: PaginationProps) {
  const totalPages = Math.max(1, Math.ceil(total / limit));

  return (
    <div className="pagination">
      <span className="muted">
        Halaman {page} dari {totalPages} &middot; total {total} {itemLabel}
      </span>
      <div>
        {pageSizeOptions && onLimitChange && (
          <label className="page-size">
            Tampilkan
            <select
              aria-label="Jumlah baris per halaman"
              value={limit}
              onChange={(event) => onLimitChange(Number(event.target.value))}
            >
              {pageSizeOptions.map((option) => (
                <option key={option} value={option}>
                  {option}
                </option>
              ))}
            </select>
            / halaman
          </label>
        )}
        <button
          type="button"
          className="btn btn-ghost"
          disabled={page <= 1}
          onClick={() => onPageChange(page - 1)}
        >
          Sebelumnya
        </button>
        <button
          type="button"
          className="btn btn-ghost"
          disabled={page >= totalPages}
          onClick={() => onPageChange(page + 1)}
        >
          Berikutnya
        </button>
      </div>
    </div>
  );
}
