import { eq, and } from "drizzle-orm";
import {
  D1Client,
  payslips,
  payrollRuns,
  payrollPeriods,
  employees,
  clientCompanies,
  sites,
  deployments,
} from "@vd/database";
import { NotFoundError } from "../types";

/**
 * Converts an integer amount in Rupees into standard Indian English words.
 */
export function numberToWordsRupees(rupees: number): string {
  if (rupees === 0) return "Rupees Zero Only";

  const ones = [
    "", "One", "Two", "Three", "Four", "Five", "Six", "Seven", "Eight", "Nine",
    "Ten", "Eleven", "Twelve", "Thirteen", "Fourteen", "Fifteen", "Sixteen",
    "Seventeen", "Eighteen", "Nineteen",
  ];
  const tens = [
    "", "", "Twenty", "Thirty", "Forty", "Fifty", "Sixty", "Seventy", "Eighty", "Ninety",
  ];

  function convertTwoDigits(n: number): string {
    if (n < 20) return ones[n] || "";
    const t = Math.floor(n / 10);
    const o = n % 10;
    const tenWord = tens[t] || "";
    return tenWord + (o > 0 ? "-" + (ones[o] || "") : "");
  }

  function convertThreeDigits(n: number): string {
    const h = Math.floor(n / 100);
    const rem = n % 100;
    let res = "";
    if (h > 0) {
      res += ones[h] + " Hundred";
      if (rem > 0) res += " ";
    }
    if (rem > 0) {
      res += convertTwoDigits(rem);
    }
    return res;
  }

  let num = Math.floor(Math.abs(rupees));
  const parts: string[] = [];

  // Crores (10,000,000)
  const crores = Math.floor(num / 10000000);
  if (crores > 0) {
    parts.push(convertThreeDigits(crores) + " Crore");
    num %= 10000000;
  }

  // Lakhs (100,000)
  const lakhs = Math.floor(num / 100000);
  if (lakhs > 0) {
    parts.push(convertTwoDigits(lakhs) + " Lakh");
    num %= 100000;
  }

  // Thousands (1,000)
  const thousands = Math.floor(num / 1000);
  if (thousands > 0) {
    parts.push(convertTwoDigits(thousands) + " Thousand");
    num %= 1000;
  }

  // Remaining hundreds & tens
  if (num > 0) {
    parts.push(convertThreeDigits(num));
  }

  return "Rupees " + parts.join(" ") + " Only";
}

export function maskString(str: string | null | undefined, visibleChars = 4): string {
  if (!str) return "—";
  if (str.length <= visibleChars) return str;
  return "X".repeat(str.length - visibleChars) + str.slice(-visibleChars);
}

export interface DetailedPayslipData {
  payslipId: string;
  employeeId: string;
  employeeCode: string;
  fullName: string;
  trade: string;
  clientCompanyName: string;
  siteName: string;
  periodMonth: number;
  periodYear: number;
  periodStartDate: string;
  periodEndDate: string;
  totalCalendarDays: number;
  payableDays: number;
  otHours: number;
  bankAccountNumberMasked: string;
  bankIfscCode: string;
  panReferenceMasked: string;
  uanReference: string;
  esicReference: string;
  earnings: {
    basicPaise: number;
    hraPaise: number;
    conveyancePaise: number;
    specialAllowancePaise: number;
    otPayPaise: number;
    bonusPaise: number;
    totalGrossPaise: number;
  };
  deductions: {
    pfEmployeePaise: number;
    esicEmployeePaise: number;
    ptPaise: number;
    lwfEmployeePaise: number;
    advanceDeductionPaise: number;
    otherDeductionsPaise: number;
    totalDeductionsPaise: number;
  };
  employerContributions: {
    pfEmployerPaise: number;
    esicEmployerPaise: number;
    lwfEmployerPaise: number;
    totalEmployerPaise: number;
  };
  netPayablePaise: number;
  netPayableRupeesWords: string;
}

export class PayslipService {
  /**
   * Retrieves full payslip data model for a worker.
   */
  public static async getPayslipData(
    db: D1Client,
    payslipId: string,
  ): Promise<DetailedPayslipData> {
    const [row] = await db
      .select({
        payslipId: payslips.id,
        payableDays: payslips.payableDays,
        otHours: payslips.otHours,
        basicEarnedPaise: payslips.basicEarnedPaise,
        hraEarnedPaise: payslips.hraEarnedPaise,
        conveyanceEarnedPaise: payslips.conveyanceEarnedPaise,
        specialAllowanceEarnedPaise: payslips.specialAllowanceEarnedPaise,
        otPayPaise: payslips.otPayPaise,
        bonusPaise: payslips.bonusPaise,
        grossEarningsPaise: payslips.grossEarningsPaise,
        pfEmployeePaise: payslips.pfEmployeePaise,
        pfEmployerPaise: payslips.pfEmployerPaise,
        esicEmployeePaise: payslips.esicEmployeePaise,
        esicEmployerPaise: payslips.esicEmployerPaise,
        ptPaise: payslips.ptPaise,
        lwfPaise: payslips.lwfPaise,
        lwfEmployerPaise: payslips.lwfEmployerPaise,
        advancesDeductionPaise: payslips.advancesDeductionPaise,
        otherDeductionsPaise: payslips.otherDeductionsPaise,
        totalDeductionsPaise: payslips.totalDeductionsPaise,
        netPayablePaise: payslips.netPayablePaise,

        periodMonth: payrollPeriods.periodMonth,
        periodYear: payrollPeriods.periodYear,
        startDate: payrollPeriods.startDate,
        endDate: payrollPeriods.endDate,
        totalCalendarDays: payrollPeriods.totalCalendarDays,

        employeeId: employees.id,
        employeeCode: employees.employeeCode,
        fullName: employees.fullName,
        trade: employees.trade,
        bankAccountNumber: employees.bankAccountNumber,
        bankIfscCode: employees.bankIfscCode,
        panReference: employees.panReference,
        uanReference: employees.uanReference,
        esicReference: employees.esicReference,
      })
      .from(payslips)
      .innerJoin(payrollRuns, eq(payslips.payrollRunId, payrollRuns.id))
      .innerJoin(payrollPeriods, eq(payrollRuns.payrollPeriodId, payrollPeriods.id))
      .innerJoin(employees, eq(payslips.employeeId, employees.id))
      .where(eq(payslips.id, payslipId));

    if (!row) {
      throw new NotFoundError(`Payslip with ID ${payslipId} not found`);
    }

    // Get active deployment to identify client and site
    const [dep] = await db
      .select({
        clientName: clientCompanies.companyName,
        siteName: sites.siteName,
      })
      .from(deployments)
      .leftJoin(clientCompanies, eq(deployments.clientCompanyId, clientCompanies.id))
      .leftJoin(sites, eq(deployments.siteId, sites.id))
      .where(
        and(
          eq(deployments.employeeId, row.employeeId),
          eq(deployments.status, "ACTIVE"),
        ),
      )
      .limit(1);

    const netRupees = Math.round(row.netPayablePaise / 100);

    return {
      payslipId: row.payslipId,
      employeeId: row.employeeId,
      employeeCode: row.employeeCode,
      fullName: row.fullName,
      trade: row.trade,
      clientCompanyName: dep?.clientName || "VD Workforce Client",
      siteName: dep?.siteName || "Headquarters / Deployed Site",
      periodMonth: row.periodMonth,
      periodYear: row.periodYear,
      periodStartDate: row.startDate,
      periodEndDate: row.endDate,
      totalCalendarDays: row.totalCalendarDays,
      payableDays: row.payableDays,
      otHours: row.otHours || 0,
      bankAccountNumberMasked: maskString(row.bankAccountNumber, 4),
      bankIfscCode: row.bankIfscCode || "—",
      panReferenceMasked: maskString(row.panReference, 4),
      uanReference: row.uanReference || "—",
      esicReference: row.esicReference || "—",
      earnings: {
        basicPaise: row.basicEarnedPaise,
        hraPaise: row.hraEarnedPaise || 0,
        conveyancePaise: row.conveyanceEarnedPaise || 0,
        specialAllowancePaise: row.specialAllowanceEarnedPaise || 0,
        otPayPaise: row.otPayPaise || 0,
        bonusPaise: row.bonusPaise || 0,
        totalGrossPaise: row.grossEarningsPaise,
      },
      deductions: {
        pfEmployeePaise: row.pfEmployeePaise || 0,
        esicEmployeePaise: row.esicEmployeePaise || 0,
        ptPaise: row.ptPaise || 0,
        lwfEmployeePaise: row.lwfPaise || 0,
        advanceDeductionPaise: row.advancesDeductionPaise || 0,
        otherDeductionsPaise: row.otherDeductionsPaise || 0,
        totalDeductionsPaise: row.totalDeductionsPaise,
      },
      employerContributions: {
        pfEmployerPaise: row.pfEmployerPaise || 0,
        esicEmployerPaise: row.esicEmployerPaise || 0,
        lwfEmployerPaise: row.lwfEmployerPaise || 0,
        totalEmployerPaise:
          (row.pfEmployerPaise || 0) +
          (row.esicEmployerPaise || 0) +
          (row.lwfEmployerPaise || 0),
      },
      netPayablePaise: row.netPayablePaise,
      netPayableRupeesWords: numberToWordsRupees(netRupees),
    };
  }

  /**
   * Generates clean, accessible, print-ready HTML for an individual payslip.
   */
  public static renderPayslipHtml(data: DetailedPayslipData): string {
    const monthNames = [
      "January", "February", "March", "April", "May", "June",
      "July", "August", "September", "October", "November", "December",
    ];
    const monthStr = monthNames[data.periodMonth - 1] || `Month ${data.periodMonth}`;

    const fmt = (paise: number) => {
      const rupees = paise / 100;
      const parts = rupees.toFixed(2).split(".");
      const intPart = parts[0] ?? "0";
      const decPart = parts[1] ?? "00";
      const lastThree = intPart.slice(-3);
      const otherNumbers = intPart.slice(0, -3);
      const formattedInt =
        otherNumbers !== ""
          ? otherNumbers.replace(/\B(?=(\d{2})+(?!\d))/g, ",") + "," + lastThree
          : lastThree;
      return `₹${formattedInt}.${decPart}`;
    };

    return `
<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <title>Payslip - ${data.employeeCode} - ${monthStr} ${data.periodYear}</title>
  <style>
    body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif; color: #0f172a; margin: 0; padding: 24px; background: #fff; line-height: 1.4; }
    .payslip-container { max-width: 800px; margin: 0 auto; border: 2px solid #cbd5e1; border-radius: 8px; padding: 24px; }
    .header { text-align: center; border-bottom: 2px solid #0f172a; padding-bottom: 14px; margin-bottom: 16px; }
    .company-title { font-size: 22px; font-weight: 900; letter-spacing: 0.5px; text-transform: uppercase; color: #1e3a8a; margin: 0; }
    .company-sub { font-size: 12px; color: #475569; margin: 4px 0 0 0; }
    .payslip-title { font-size: 15px; font-weight: 800; text-transform: uppercase; margin-top: 8px; color: #0f172a; background: #f1f5f9; display: inline-block; padding: 4px 16px; border-radius: 4px; }
    .meta-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 12px; font-size: 12px; margin-bottom: 16px; padding: 12px; background: #f8fafc; border-radius: 6px; }
    .meta-row { display: flex; justify-content: space-between; margin-bottom: 4px; }
    .meta-label { color: #64748b; font-weight: 600; }
    .meta-value { color: #0f172a; font-weight: 700; }
    .table-section { display: grid; grid-template-columns: 1fr 1fr; gap: 16px; margin-bottom: 16px; }
    table { width: 100%; border-collapse: collapse; font-size: 12px; }
    th { background: #e2e8f0; padding: 8px 10px; text-align: left; font-size: 11px; text-transform: uppercase; letter-spacing: 0.5px; border-bottom: 1px solid #cbd5e1; }
    td { padding: 6px 10px; border-bottom: 1px solid #f1f5f9; }
    .amount-col { text-align: right; font-weight: 700; font-family: monospace; }
    .total-row td { background: #f8fafc; font-weight: 800; border-top: 2px solid #cbd5e1; border-bottom: 2px solid #cbd5e1; }
    .net-box { background: #ecfdf5; border: 2px solid #10b981; border-radius: 6px; padding: 14px 18px; margin-bottom: 16px; display: flex; justify-content: space-between; align-items: center; }
    .net-title { font-size: 13px; font-weight: 700; color: #065f46; text-transform: uppercase; }
    .net-amount { font-size: 24px; font-weight: 900; color: #047857; font-family: monospace; }
    .words-box { font-size: 12px; font-weight: 700; color: #1e293b; margin-top: 4px; }
    .disclaimer { font-size: 10px; color: #64748b; margin-top: 16px; border-top: 1px dashed #cbd5e1; padding-top: 12px; text-align: center; }
    @media print { body { padding: 0; } .payslip-container { border: none; padding: 0; } }
  </style>
</head>
<body>
  <div class="payslip-container">
    <div class="header">
      <div class="company-title">VD Workforce Private Limited</div>
      <div class="company-sub">Industrial Manpower, Technical Staffing & Compliance Solutions</div>
      <div class="payslip-title">Salary Slip &bull; ${monthStr} ${data.periodYear}</div>
    </div>

    <div class="meta-grid">
      <div>
        <div class="meta-row"><span class="meta-label">Employee Code:</span><span class="meta-value">${data.employeeCode}</span></div>
        <div class="meta-row"><span class="meta-label">Employee Name:</span><span class="meta-value">${data.fullName}</span></div>
        <div class="meta-row"><span class="meta-label">Designation / Trade:</span><span class="meta-value">${data.trade}</span></div>
        <div class="meta-row"><span class="meta-label">Client / Deployed Site:</span><span class="meta-value">${data.clientCompanyName} - ${data.siteName}</span></div>
        <div class="meta-row"><span class="meta-label">Bank Account:</span><span class="meta-value">${data.bankAccountNumberMasked} (${data.bankIfscCode})</span></div>
      </div>
      <div>
        <div class="meta-row"><span class="meta-label">Pay Period:</span><span class="meta-value">${data.periodStartDate} to ${data.periodEndDate}</span></div>
        <div class="meta-row"><span class="meta-label">Calendar Days:</span><span class="meta-value">${data.totalCalendarDays} Days</span></div>
        <div class="meta-row"><span class="meta-label">Payable Days:</span><span class="meta-value">${data.payableDays} Days</span></div>
        <div class="meta-row"><span class="meta-label">Overtime Hours:</span><span class="meta-value">${data.otHours} Hours</span></div>
        <div class="meta-row"><span class="meta-label">PAN:</span><span class="meta-value">${data.panReferenceMasked}</span></div>
        <div class="meta-row"><span class="meta-label">UAN / ESIC IP:</span><span class="meta-value">${data.uanReference} / ${data.esicReference}</span></div>
      </div>
    </div>

    <div class="table-section">
      <!-- Earnings Table -->
      <div>
        <table>
          <thead>
            <tr><th>Earnings Component</th><th style="text-align: right;">Amount</th></tr>
          </thead>
          <tbody>
            <tr><td>Basic Pay</td><td class="amount-col">${fmt(data.earnings.basicPaise)}</td></tr>
            <tr><td>House Rent Allowance (HRA)</td><td class="amount-col">${fmt(data.earnings.hraPaise)}</td></tr>
            <tr><td>Conveyance Allowance</td><td class="amount-col">${fmt(data.earnings.conveyancePaise)}</td></tr>
            <tr><td>Special Allowance</td><td class="amount-col">${fmt(data.earnings.specialAllowancePaise)}</td></tr>
            <tr><td>Approved Overtime Pay</td><td class="amount-col">${fmt(data.earnings.otPayPaise)}</td></tr>
            ${data.earnings.bonusPaise > 0 ? `<tr><td>Statutory Bonus</td><td class="amount-col">${fmt(data.earnings.bonusPaise)}</td></tr>` : ""}
            <tr class="total-row">
              <td>Total Gross Earnings (A)</td>
              <td class="amount-col">${fmt(data.earnings.totalGrossPaise)}</td>
            </tr>
          </tbody>
        </table>
      </div>

      <!-- Deductions Table -->
      <div>
        <table>
          <thead>
            <tr><th>Deductions Component</th><th style="text-align: right;">Amount</th></tr>
          </thead>
          <tbody>
            <tr><td>Provident Fund (12%)</td><td class="amount-col">${fmt(data.deductions.pfEmployeePaise)}</td></tr>
            <tr><td>ESIC Employee Share (0.75%)</td><td class="amount-col">${fmt(data.deductions.esicEmployeePaise)}</td></tr>
            <tr><td>Professional Tax (PT)</td><td class="amount-col">${fmt(data.deductions.ptPaise)}</td></tr>
            <tr><td>Labour Welfare Fund (LWF)</td><td class="amount-col">${fmt(data.deductions.lwfEmployeePaise)}</td></tr>
            <tr><td>Advance Recovery</td><td class="amount-col">${fmt(data.deductions.advanceDeductionPaise)}</td></tr>
            <tr><td>Other Deductions (PPE/Mess)</td><td class="amount-col">${fmt(data.deductions.otherDeductionsPaise)}</td></tr>
            <tr class="total-row">
              <td>Total Deductions (B)</td>
              <td class="amount-col">${fmt(data.deductions.totalDeductionsPaise)}</td>
            </tr>
          </tbody>
        </table>
      </div>
    </div>

    <!-- Final Net Pay Box -->
    <div class="net-box">
      <div>
        <div class="net-title">Net Take-Home Pay (A &minus; B)</div>
        <div class="words-box">${data.netPayableRupeesWords}</div>
      </div>
      <div class="net-amount">${fmt(data.netPayablePaise)}</div>
    </div>

    <!-- Employer Statutory Contributions -->
    <div style="font-size: 11px; color: #475569; background: #f8fafc; padding: 8px 12px; border-radius: 4px; border: 1px solid #e2e8f0;">
      <strong>Employer Statutory Contributions (Not Deducted From Net Pay):</strong>
      PF Share: ${fmt(data.employerContributions.pfEmployerPaise)} &bull; 
      ESIC Share: ${fmt(data.employerContributions.esicEmployerPaise)} &bull; 
      LWF Share: ${fmt(data.employerContributions.lwfEmployerPaise)} &bull; 
      Total: ${fmt(data.employerContributions.totalEmployerPaise)}
    </div>

    <div class="disclaimer">
      This is a computer-generated salary slip and requires no physical signature. Questions regarding calculations should be directed to VD Workforce HR / Payroll Operations.
    </div>
  </div>
</body>
</html>
    `.trim();
  }

  /**
   * Generates a multi-payslip batch document containing all payslips in a payroll run.
   */
  public static async renderRunBatchPayslipsHtml(
    db: D1Client,
    payrollRunId: string,
  ): Promise<string> {
    const runPayslips = await db
      .select({ id: payslips.id })
      .from(payslips)
      .where(eq(payslips.payrollRunId, payrollRunId));

    if (runPayslips.length === 0) {
      throw new NotFoundError(`No payslips found for payroll run ${payrollRunId}`);
    }

    const pages: string[] = [];
    for (const p of runPayslips) {
      const data = await this.getPayslipData(db, p.id);
      pages.push(this.renderPayslipHtml(data));
    }

    return `
<!DOCTYPE html>
<html>
<head>
  <meta charset="UTF-8"/>
  <title>Batch Payslips - Run ${payrollRunId}</title>
  <style>
    @media print {
      .page-break { page-break-after: always; break-after: page; }
    }
  </style>
</head>
<body>
  ${pages.join('\n<div class="page-break" style="margin-bottom: 40px;"></div>\n')}
</body>
</html>
    `.trim();
  }
}
