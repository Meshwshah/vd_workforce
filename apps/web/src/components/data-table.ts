/**
 * VD Workforce - Reusable Data Table & Grid Component System
 * Day 8 Implementation: Responsive data table, sorting, selection, toolbar, and pagination
 */

export interface DataTableColumn<T> {
  key: string;
  header: string;
  width?: string;
  sortable?: boolean;
  align?: "left" | "center" | "right";
  render?: (row: T, index: number) => string;
}

export interface DataTableOptions<T> {
  striped?: boolean;
  selectable?: boolean;
  selectedIds?: string[];
  rowIdKey?: keyof T;
  currentSortKey?: string;
  currentSortDirection?: "asc" | "desc";
  emptyStateHtml?: string;
}

/**
 * Render Accessible Data Table
 */
export function renderDataTable<T extends Record<string, any>>(
  columns: DataTableColumn<T>[],
  data: T[],
  options: DataTableOptions<T> = {},
): string {
  if (!data || data.length === 0) {
    return (
      options.emptyStateHtml ||
      `
    <div class="vd-table-empty" role="status">
      <p class="vd-empty-message">No matching records found.</p>
    </div>`
    );
  }

  const {
    striped = true,
    selectable = false,
    selectedIds = [],
    rowIdKey = "id" as keyof T,
    currentSortKey,
    currentSortDirection = "asc",
  } = options;

  const headerCells = columns
    .map((col) => {
      const isSorted = currentSortKey === col.key;
      const sortIcon = isSorted
        ? currentSortDirection === "asc"
          ? " ▲"
          : " ▼"
        : "";
      const sortableClass = col.sortable ? "sortable" : "";
      const styleWidth = col.width ? `style="width: ${col.width};"` : "";
      const alignClass = col.align ? `text-${col.align}` : "";

      return `
      <th scope="col" class="${sortableClass} ${alignClass}" data-key="${col.key}" ${styleWidth}>
        ${col.header}${sortIcon}
      </th>`;
    })
    .join("");

  const theadHtml = `
    <thead>
      <tr>
        ${selectable ? `<th scope="col" style="width: 40px;"><input type="checkbox" aria-label="Select all rows" class="vd-choice-input" /></th>` : ""}
        ${headerCells}
      </tr>
    </thead>
  `;

  const rowsHtml = data
    .map((row, index) => {
      const rowId = String(row[rowIdKey] ?? index);
      const isSelected = selectedIds.includes(rowId);
      const rowClass = isSelected ? "selected" : "";

      const cellsHtml = columns
        .map((col) => {
          const value = col.render
            ? col.render(row, index)
            : String(row[col.key] ?? "");
          const alignClass = col.align ? `class="text-${col.align}"` : "";
          return `<td ${alignClass}>${value}</td>`;
        })
        .join("");

      return `
      <tr class="${rowClass}" data-row-id="${rowId}">
        ${selectable ? `<td><input type="checkbox" aria-label="Select row ${rowId}" class="vd-choice-input" ${isSelected ? "checked" : ""} /></td>` : ""}
        ${cellsHtml}
      </tr>`;
    })
    .join("");

  return `
<div class="vd-table-responsive" role="region" aria-label="Data Table" tabindex="0">
  <table class="vd-table ${striped ? "vd-table-striped" : ""}">
    ${theadHtml}
    <tbody>
      ${rowsHtml}
    </tbody>
  </table>
</div>
`;
}

/**
 * Render Table Search Field
 */
export function renderSearchField(
  id: string,
  placeholder = "Search records...",
  value = "",
): string {
  return `
<div class="vd-search-field" role="search">
  <span class="vd-search-icon" aria-hidden="true">🔍</span>
  <input 
    type="search" 
    id="${id}" 
    name="${id}" 
    class="vd-search-input" 
    placeholder="${placeholder}" 
    value="${value}"
    aria-label="${placeholder}"
  />
</div>
`;
}

/**
 * Render Dropdown Filter
 */
export function renderFilterSelect(
  id: string,
  label: string,
  options: Array<{ value: string; label: string }>,
  selectedValue = "",
): string {
  const optionsHtml = options
    .map(
      (opt) =>
        `<option value="${opt.value}" ${opt.value === selectedValue ? "selected" : ""}>${opt.label}</option>`,
    )
    .join("");

  return `
<div class="vd-filter-item">
  <label for="${id}" class="sr-only">${label}</label>
  <select id="${id}" name="${id}" class="vd-select" aria-label="${label}">
    ${optionsHtml}
  </select>
</div>
`;
}

/**
 * Render Table Toolbar
 */
export function renderTableToolbar(
  searchHtml = "",
  filtersHtml = "",
  actionsHtml = "",
): string {
  return `
<div class="vd-table-toolbar" role="toolbar" aria-label="Table Controls">
  <div class="vd-toolbar-left">
    ${searchHtml}
  </div>
  <div class="vd-toolbar-filters">
    ${filtersHtml}
  </div>
  <div class="vd-toolbar-actions">
    ${actionsHtml}
  </div>
</div>
`;
}

/**
 * Render Accessible Pagination Controls
 */
export function renderPagination(
  currentPage: number,
  totalPages: number,
  totalItems: number,
  itemsPerPage: number,
): string {
  const startItem = totalItems === 0 ? 0 : (currentPage - 1) * itemsPerPage + 1;
  const endItem = Math.min(currentPage * itemsPerPage, totalItems);

  const prevDisabled = currentPage <= 1;
  const nextDisabled = currentPage >= totalPages;

  let pageButtonsHtml = "";
  for (let p = 1; p <= totalPages; p++) {
    // Show first, last, and window around current
    if (p === 1 || p === totalPages || (p >= currentPage - 1 && p <= currentPage + 1)) {
      pageButtonsHtml += `
      <button 
        type="button" 
        class="vd-pagination-btn ${p === currentPage ? "active" : ""}" 
        aria-current="${p === currentPage ? "page" : "false"}"
        data-page="${p}"
      >${p}</button>`;
    } else if (p === currentPage - 2 || p === currentPage + 2) {
      pageButtonsHtml += `<span class="vd-pagination-ellipsis" aria-hidden="true">…</span>`;
    }
  }

  return `
<nav class="vd-pagination" aria-label="Table Pagination">
  <div class="vd-pagination-info">
    Showing <span class="vd-mono">${startItem}</span> to <span class="vd-mono">${endItem}</span> of <span class="vd-mono">${totalItems}</span> records
  </div>
  <div class="vd-pagination-controls">
    <button 
      type="button" 
      class="vd-pagination-btn" 
      data-page="${currentPage - 1}"
      ${prevDisabled ? "disabled aria-disabled='true'" : ""}
      aria-label="Previous Page"
    >‹ Previous</button>
    ${pageButtonsHtml}
    <button 
      type="button" 
      class="vd-pagination-btn" 
      data-page="${currentPage + 1}"
      ${nextDisabled ? "disabled aria-disabled='true'" : ""}
      aria-label="Next Page"
    >Next ›</button>
  </div>
</nav>
`;
}
