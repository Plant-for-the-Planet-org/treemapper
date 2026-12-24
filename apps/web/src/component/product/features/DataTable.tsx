import type { FeatureTable } from './types';

/**
 * A comparison table. A phone has no room for the columns, so there each row
 * becomes a small block that names the column above every value.
 */
export function DataTable({ columns, rows, title }: FeatureTable) {
  /** Without a head, the first column names the row. */
  const rowsHaveNames = columns[0] === '';

  return (
    <>
      <div className="md:hidden">
        {rows.map(row => (
          <div key={row[0]} className="border-t border-tm-rule py-4">
            {rowsHaveNames && <h3 className="mb-2 text-base font-extrabold text-tm-ink">{row[0]}</h3>}
            <dl className="space-y-2">
              {columns.map(
                (column, i) =>
                  column && (
                    <div key={column}>
                      <dt className="text-[13px] font-semibold text-tm-body">{column}</dt>
                      <dd className="text-[15px] leading-[1.5] text-tm-ink">{row[i]}</dd>
                    </div>
                  ),
              )}
            </dl>
          </div>
        ))}
      </div>

      <table className="hidden w-full border-collapse text-left text-[15px] leading-[1.55] md:table">
        <caption className="sr-only">{title}</caption>
        <thead>
          <tr>
            {columns.map((column, i) => (
              <th key={i} scope="col" className="py-3 pr-6 align-bottom font-extrabold text-tm-ink">
                {column}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map(row => (
            <tr key={row[0]} className="border-t border-tm-rule">
              {row.map((cell, i) =>
                i === 0 && rowsHaveNames ? (
                  <th key={i} scope="row" className="w-[20%] py-3.5 pr-6 align-top font-bold text-tm-ink">
                    {cell}
                  </th>
                ) : (
                  <td key={i} className="py-3.5 pr-6 align-top text-tm-body">
                    {cell}
                  </td>
                ),
              )}
            </tr>
          ))}
        </tbody>
      </table>
    </>
  );
}
