import PDFDocument from 'pdfkit';
import type { BudgetInsightsDTO } from './budgetService.ts';

const COLORS = {
  emerald: '#059669',
  emeraldDark: '#047857',
  emeraldSoft: '#ECFDF5',
  amber: '#D97706',
  red: '#DC2626',
  ink: '#0F172A',
  muted: '#475569',
  subtle: '#64748B',
  border: '#E2E8E5',
  rowAlt: '#F8FAF9',
  white: '#FFFFFF',
};

function fmtRs(amount: number): string {
  const num = Number.isFinite(amount) ? amount : 0;
  return `Rs. ${num.toLocaleString('en-IN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

function truncateText(value: string, maxLen: number): string {
  const clean = value.replace(/\s+/g, ' ').trim();
  if (clean.length <= maxLen) return clean;
  return `${clean.slice(0, Math.max(0, maxLen - 1))}…`;
}

export function generateBudgetPdfBuffer(
  insights: BudgetInsightsDTO,
  householdName: string,
): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({
      size: 'A4',
      margin: 40,
      bufferPages: true,
      info: {
        Title: `Smart Pantry AI — Budget Summary (${insights.monthLabel})`,
        Author: 'Smart Pantry AI',
        Subject: `Monthly household grocery budget and spending insights for ${insights.monthLabel}`,
      },
    });

    const chunks: Buffer[] = [];
    doc.on('data', (chunk: Buffer) => chunks.push(chunk));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);

    const pageWidth = doc.page.width;
    const pageHeight = doc.page.height;
    const margin = 40;
    const contentWidth = pageWidth - margin * 2;
    const bottomLimit = pageHeight - 52;

    let y = margin;

    const ensureSpace = (needed: number) => {
      if (y + needed > bottomLimit) {
        doc.addPage();
        y = margin;
        return true;
      }
      return false;
    };

    // --- Header Banner ---
    doc.roundedRect(margin, y, contentWidth, 64, 8).fill(COLORS.emerald);
    doc
      .fillColor(COLORS.white)
      .font('Helvetica-Bold')
      .fontSize(16)
      .text('Smart Pantry AI', margin + 16, y + 14, { width: contentWidth - 180 });
    doc
      .font('Helvetica')
      .fontSize(10)
      .text('Monthly Budget & Spending Summary', margin + 16, y + 36, { width: contentWidth - 180 });

    doc
      .font('Helvetica-Bold')
      .fontSize(11)
      .text(insights.monthLabel, margin + contentWidth - 160, y + 15, {
        width: 144,
        align: 'right',
      });
    doc
      .font('Helvetica')
      .fontSize(8.5)
      .text(truncateText(householdName || 'My Household', 28), margin + contentWidth - 160, y + 32, {
        width: 144,
        align: 'right',
      });
    doc
      .font('Helvetica')
      .fontSize(7.5)
      .text(`Generated ${new Date().toLocaleDateString('en-IN')}`, margin + contentWidth - 160, y + 45, {
        width: 144,
        align: 'right',
      });

    y += 80;

    // --- 4 KPI Summary Cards ---
    const cardGap = 10;
    const cardWidth = (contentWidth - cardGap * 3) / 4;
    const cardHeight = 58;

    const statusLabel =
      insights.status === 'over_budget'
        ? 'Over budget'
        : insights.status === 'approaching'
          ? 'Approaching limit'
          : 'On track';
    const statusColor =
      insights.status === 'over_budget'
        ? COLORS.red
        : insights.status === 'approaching'
          ? COLORS.amber
          : COLORS.emeraldDark;

    const kpis = [
      {
        label: 'MONTHLY BUDGET',
        value: fmtRs(insights.budgetInr),
        sub: `${statusLabel} (${insights.utilizationPct}%)`,
        subColor: statusColor,
      },
      {
        label: 'ACTUAL SPEND',
        value: fmtRs(insights.spendInr),
        sub:
          insights.prevMonthDeltaPct !== null
            ? `${insights.prevMonthDeltaPct > 0 ? '+' : ''}${insights.prevMonthDeltaPct}% vs last month`
            : `${insights.purchaseCount} purchase${insights.purchaseCount === 1 ? '' : 's'}`,
        subColor: COLORS.subtle,
      },
      {
        label: insights.remainingInr >= 0 ? 'REMAINING BUDGET' : 'OVER BUDGET BY',
        value: fmtRs(Math.abs(insights.remainingInr)),
        sub: insights.isCurrentMonth
          ? `Est. end: ${fmtRs(insights.projectedMonthEndInr)}`
          : `Avg item: ${fmtRs(insights.avgPurchaseInr)}`,
        subColor: insights.remainingInr >= 0 ? COLORS.emeraldDark : COLORS.red,
      },
      {
        label: 'WASTE COST',
        value: fmtRs(insights.wastedInr),
        sub: `${insights.wastedKg.toFixed(2)} kg (${insights.wasteShareOfSpendPct}% spend)`,
        subColor: insights.wastedInr > 0 ? COLORS.red : COLORS.subtle,
      },
    ];

    kpis.forEach((kpi, idx) => {
      const x = margin + idx * (cardWidth + cardGap);
      doc.roundedRect(x, y, cardWidth, cardHeight, 6).fillAndStroke(COLORS.white, COLORS.border);
      doc
        .fillColor(COLORS.subtle)
        .font('Helvetica-Bold')
        .fontSize(6.8)
        .text(kpi.label, x + 9, y + 9, { width: cardWidth - 18 });
      doc
        .fillColor(COLORS.ink)
        .font('Helvetica-Bold')
        .fontSize(10.5)
        .text(kpi.value, x + 9, y + 23, { width: cardWidth - 18 });
      doc
        .fillColor(kpi.subColor)
        .font('Helvetica')
        .fontSize(7.2)
        .text(kpi.sub, x + 9, y + 40, { width: cardWidth - 18 });
    });

    y += cardHeight + 14;

    // --- Budget Pace Bar ---
    doc.roundedRect(margin, y, contentWidth, 38, 6).fillAndStroke(COLORS.rowAlt, COLORS.border);
    doc
      .fillColor(COLORS.ink)
      .font('Helvetica-Bold')
      .fontSize(8.5)
      .text('Monthly Budget Utilization', margin + 12, y + 8);
    doc
      .fillColor(COLORS.muted)
      .font('Helvetica')
      .fontSize(8)
      .text(
        `${fmtRs(insights.spendInr)} / ${fmtRs(insights.budgetInr)}  (${insights.utilizationPct}%)`,
        margin + 12,
        y + 8,
        { width: contentWidth - 24, align: 'right' },
      );

    const barX = margin + 12;
    const barY = y + 23;
    const barW = contentWidth - 24;
    const barH = 7;
    doc.roundedRect(barX, barY, barW, barH, 3.5).fill('#E2E8F0');
    const fillRatio = Math.min(1, Math.max(0, insights.utilizationPct / 100));
    if (fillRatio > 0) {
      doc.roundedRect(barX, barY, Math.max(6, barW * fillRatio), barH, 3.5).fill(statusColor);
    }

    y += 52;

    // --- Helper for styled table rendering ---
    const renderSectionTitle = (title: string, rightNote?: string) => {
      ensureSpace(36);
      doc.fillColor(COLORS.ink).font('Helvetica-Bold').fontSize(11).text(title, margin, y);
      if (rightNote) {
        doc
          .fillColor(COLORS.subtle)
          .font('Helvetica')
          .fontSize(8)
          .text(rightNote, margin, y + 2, { width: contentWidth, align: 'right' });
      }
      y += 18;
    };

    const drawTableHeader = (cols: Array<{ label: string; width: number; align?: 'left' | 'right' }>) => {
      doc.rect(margin, y, contentWidth, 18).fill(COLORS.emeraldSoft);
      let cx = margin + 6;
      doc.fillColor(COLORS.emeraldDark).font('Helvetica-Bold').fontSize(7.5);
      for (const col of cols) {
        doc.text(col.label, cx, y + 5.5, { width: col.width - 6, align: col.align ?? 'left' });
        cx += col.width;
      }
      y += 18;
    };

    const drawTableRow = (
      cols: Array<{ width: number; align?: 'left' | 'right' }>,
      values: string[],
      rowIndex: number,
      highlightIdx?: number,
      highlightColor?: string,
    ) => {
      const rowH = 17;
      if (ensureSpace(rowH + 6)) {
        return false;
      }
      if (rowIndex % 2 === 1) {
        doc.rect(margin, y, contentWidth, rowH).fill(COLORS.rowAlt);
      }
      let cx = margin + 6;
      cols.forEach((col, i) => {
        const isHi = highlightIdx === i && highlightColor;
        doc
          .fillColor(isHi ? highlightColor : COLORS.ink)
          .font(isHi ? 'Helvetica-Bold' : 'Helvetica')
          .fontSize(7.6)
          .text(values[i] ?? '', cx, y + 5, { width: col.width - 6, align: col.align ?? 'left', lineBreak: false });
        cx += col.width;
      });
      doc
        .moveTo(margin, y + rowH)
        .lineTo(margin + contentWidth, y + rowH)
        .strokeColor(COLORS.border)
        .lineWidth(0.5)
        .stroke();
      y += rowH;
      return true;
    };

    // --- Category Breakdown ---
    renderSectionTitle('Category Breakdown', `${insights.categoryBreakdown.length} active categories`);
    if (insights.categoryBreakdown.length === 0) {
      doc
        .fillColor(COLORS.subtle)
        .font('Helvetica')
        .fontSize(8.5)
        .text(`No category spend or waste recorded in ${insights.monthLabel}.`, margin, y);
      y += 22;
    } else {
      const catCols: Array<{ label: string; width: number; align?: 'left' | 'right' }> = [
        { label: 'Category', width: 155 },
        { label: 'Items', width: 50, align: 'right' },
        { label: 'Spend', width: 92, align: 'right' },
        { label: 'Share', width: 52, align: 'right' },
        { label: 'Consumed', width: 83, align: 'right' },
        { label: 'Waste Cost', width: contentWidth - 432, align: 'right' },
      ];
      drawTableHeader(catCols);
      insights.categoryBreakdown.forEach((row, idx) => {
        const drew = drawTableRow(
          catCols,
          [
            truncateText(row.category, 26),
            String(row.purchaseCount),
            fmtRs(row.spendInr),
            `${row.shareOfSpendPct}%`,
            fmtRs(row.consumedValueInr),
            fmtRs(row.wastedInr),
          ],
          idx,
          5,
          row.wastedInr > 0 ? COLORS.red : COLORS.muted,
        );
        if (!drew) {
          drawTableHeader(catCols);
          drawTableRow(
            catCols,
            [
              truncateText(row.category, 26),
              String(row.purchaseCount),
              fmtRs(row.spendInr),
              `${row.shareOfSpendPct}%`,
              fmtRs(row.consumedValueInr),
              fmtRs(row.wastedInr),
            ],
            idx,
            5,
            row.wastedInr > 0 ? COLORS.red : COLORS.muted,
          );
        }
      });
      y += 16;
    }

    // --- Top Waste-Cost Items ---
    renderSectionTitle('Top Waste-Cost Items', insights.wastedInr > 0 ? `Total lost: ${fmtRs(insights.wastedInr)}` : undefined);
    if (insights.topWasteCostItems.length === 0) {
      doc
        .fillColor(COLORS.emeraldDark)
        .font('Helvetica')
        .fontSize(8.5)
        .text(`No food waste recorded in ${insights.monthLabel}. Every rupee spent stayed on the plate.`, margin, y);
      y += 22;
    } else {
      const wasteCols: Array<{ label: string; width: number; align?: 'left' | 'right' }> = [
        { label: 'Item', width: 135 },
        { label: 'Category', width: 105 },
        { label: 'Top Reason', width: 95 },
        { label: 'Wasted (kg)', width: 60, align: 'right' },
        { label: 'Cost Lost', width: 75, align: 'right' },
        { label: 'Share', width: contentWidth - 470, align: 'right' },
      ];
      drawTableHeader(wasteCols);
      insights.topWasteCostItems.forEach((item, idx) => {
        const vals = [
          truncateText(item.itemName, 22),
          truncateText(item.category, 18),
          truncateText(item.topReason, 16),
          item.wastedKg.toFixed(2),
          fmtRs(item.wastedInr),
          `${item.shareOfWastePct}%`,
        ];
        if (!drawTableRow(wasteCols, vals, idx, 4, COLORS.red)) {
          drawTableHeader(wasteCols);
          drawTableRow(wasteCols, vals, idx, 4, COLORS.red);
        }
      });
      y += 16;
    }

    // --- Monthly Purchases & Receipts ---
    renderSectionTitle(
      'Purchases & Receipt Items',
      `${insights.purchaseCount} item${insights.purchaseCount === 1 ? '' : 's'} totaling ${fmtRs(insights.spendInr)}`,
    );
    if (insights.purchases.length === 0) {
      doc
        .fillColor(COLORS.subtle)
        .font('Helvetica')
        .fontSize(8.5)
        .text(`No pantry purchases logged in ${insights.monthLabel}.`, margin, y);
      y += 18;
    } else {
      const pCols: Array<{ label: string; width: number; align?: 'left' | 'right' }> = [
        { label: 'Date', width: 68 },
        { label: 'Item', width: 135 },
        { label: 'Category', width: 95 },
        { label: 'Qty', width: 66 },
        { label: 'Location', width: 76 },
        { label: 'Amount', width: contentWidth - 440, align: 'right' },
      ];
      drawTableHeader(pCols);
      insights.purchases.forEach((p, idx) => {
        const vals = [
          p.purchaseDate,
          truncateText(p.name, 22),
          truncateText(p.category, 16),
          truncateText(`${p.quantity} ${p.unit}`, 12),
          truncateText(p.storageLocation, 14),
          fmtRs(p.purchasePriceInr),
        ];
        if (!drawTableRow(pCols, vals, idx)) {
          drawTableHeader(pCols);
          drawTableRow(pCols, vals, idx);
        }
      });

      // Totals footer row
      ensureSpace(22);
      doc.rect(margin, y, contentWidth, 20).fill(COLORS.emeraldSoft);
      doc
        .fillColor(COLORS.emeraldDark)
        .font('Helvetica-Bold')
        .fontSize(8.2)
        .text('Total Monthly Spend', margin + 6, y + 6, { width: contentWidth - 110, align: 'right' });
      doc.text(fmtRs(insights.spendInr), margin + contentWidth - 96, y + 6, { width: 90, align: 'right' });
      y += 26;
    }

    // --- Page numbers & footer ---
    const range = doc.bufferedPageRange();
    for (let i = range.start; i < range.start + range.count; i += 1) {
      doc.switchToPage(i);
      const savedBottom = doc.page.margins.bottom;
      doc.page.margins.bottom = 0;
      doc
        .fillColor(COLORS.subtle)
        .font('Helvetica')
        .fontSize(7.5)
        .text(
          `Smart Pantry AI  |  ${insights.monthLabel}  |  Page ${i + 1} of ${range.count}`,
          margin,
          pageHeight - 30,
          { width: contentWidth, align: 'center', lineBreak: false },
        );
      doc.page.margins.bottom = savedBottom;
    }

    doc.end();
  });
}
