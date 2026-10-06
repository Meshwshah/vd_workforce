/**
 * VD Workforce - Skeleton & Loading States
 * Day 8 Implementation: Accessible pulse skeleton loaders for tables, cards, and stat tiles
 */

/**
 * Render Skeleton Table Rows for Loading Feedback
 */
export function renderSkeletonTable(rows = 5, cols = 5): string {
  let rowsHtml = "";
  for (let r = 0; r < rows; r++) {
    let cellsHtml = "";
    for (let c = 0; c < cols; c++) {
      cellsHtml += `
      <td>
        <div class="vd-skeleton" style="height: 16px; width: ${80 + ((r * 13 + c * 17) % 20)}%;"></div>
      </td>`;
    }
    rowsHtml += `<tr>${cellsHtml}</tr>`;
  }

  return `
<div class="vd-table-responsive" aria-busy="true" aria-label="Loading table data">
  <table class="vd-table">
    <thead>
      <tr>
        ${Array.from({ length: cols })
          .map(
            () =>
              `<th><div class="vd-skeleton" style="height: 14px; width: 60%;"></div></th>`,
          )
          .join("")}
      </tr>
    </thead>
    <tbody>
      ${rowsHtml}
    </tbody>
  </table>
</div>
`;
}

/**
 * Render Skeleton Cards for Loading Feedback
 */
export function renderSkeletonCard(count = 3): string {
  let cardsHtml = "";
  for (let i = 0; i < count; i++) {
    cardsHtml += `
    <div class="vd-card" aria-busy="true">
      <div class="vd-skeleton" style="height: 20px; width: 40%; margin-bottom: 12px;"></div>
      <div class="vd-skeleton" style="height: 14px; width: 90%; margin-bottom: 8px;"></div>
      <div class="vd-skeleton" style="height: 14px; width: 60%;"></div>
    </div>`;
  }
  return `<div class="vd-card-grid">${cardsHtml}</div>`;
}

/**
 * Render Skeleton Stat Tiles
 */
export function renderSkeletonStat(count = 4): string {
  let statsHtml = "";
  for (let i = 0; i < count; i++) {
    statsHtml += `
    <div class="vd-stat-card" aria-busy="true">
      <div class="vd-skeleton" style="height: 14px; width: 50%; margin-bottom: 8px;"></div>
      <div class="vd-skeleton" style="height: 28px; width: 70%; margin-bottom: 8px;"></div>
      <div class="vd-skeleton" style="height: 12px; width: 35%;"></div>
    </div>`;
  }
  return `<div class="vd-stat-grid">${statsHtml}</div>`;
}
