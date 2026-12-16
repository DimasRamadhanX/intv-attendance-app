import { ReactNode, TdHTMLAttributes } from 'react';
import { Pagination, PaginationProps } from './Pagination';

export interface DataTableColumn<T> {
  key: string;
  header: ReactNode;
  headerClassName?: string;
  className?: string;
  render: (row: T) => ReactNode;
  /**
   * Kembalikan true untuk melewati sel pada baris ini, misalnya baris
   * lanjutan dari sel yang digabung dengan `rowSpan`.
   */
  skipCell?: (row: T) => boolean;
  /** Atribut tambahan untuk <td>, misalnya `{ rowSpan: 3 }`. */
  cellProps?: (row: T) => TdHTMLAttributes<HTMLTableCellElement> | undefined;
}

export interface DataTableProps<T> {
  columns: DataTableColumn<T>[];
  rows: T[];
  rowKey: (row: T) => string | number;
  loading?: boolean;
  loadingText?: string;
  emptyText?: string;
  pagination?: PaginationProps;
  wrapperClassName?: string;
  tableClassName?: string;
}

export function DataTable<T>({
  columns,
  rows,
  rowKey,
  loading = false,
  loadingText = 'Memuat data...',
  emptyText = 'Belum ada data.',
  pagination,
  wrapperClassName = 'card table-wrapper',
  tableClassName = 'table',
}: DataTableProps<T>) {
  return (
    <>
      <div className={wrapperClassName}>
        <table className={tableClassName}>
          <thead>
            <tr>
              {columns.map((column) => (
                <th key={column.key} className={column.headerClassName}>
                  {column.header}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {loading ? (
              <tr>
                <td colSpan={columns.length} className="muted">
                  {loadingText}
                </td>
              </tr>
            ) : rows.length === 0 ? (
              <tr>
                <td colSpan={columns.length} className="muted">
                  {emptyText}
                </td>
              </tr>
            ) : (
              rows.map((row) => (
                <tr key={rowKey(row)}>
                  {columns.map((column) => {
                    if (column.skipCell?.(row)) {
                      return null;
                    }
                    const extra = column.cellProps?.(row);
                    return (
                      <td
                        key={column.key}
                        className={column.className}
                        {...extra}
                      >
                        {column.render(row)}
                      </td>
                    );
                  })}
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
      {pagination && <Pagination {...pagination} />}
    </>
  );
}
