import PDFDocument from "pdfkit";
import { Account, Transaction } from "../models/types";

function formatCents(cents: number): string {
  return `$${(cents / 100).toFixed(2)}`;
}

export function generateStatementPdf(
  account: Account,
  transactions: Transaction[],
  from: Date,
  to: Date
): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ margin: 50 });
    const chunks: Buffer[] = [];
    doc.on("data", (chunk) => chunks.push(chunk));
    doc.on("end", () => resolve(Buffer.concat(chunks)));
    doc.on("error", reject);

    doc.fontSize(18).text("Account Statement", { align: "center" });
    doc.moveDown();
    doc.fontSize(10).text(`Account: ${account.id}`);
    doc.text(`Currency: ${account.currency}`);
    doc.text(`Period: ${from.toDateString()} – ${to.toDateString()}`);
    doc.text(`Current balance: ${formatCents(account.balanceCents)}`);
    doc.moveDown();

    doc.fontSize(12).text("Transactions", { underline: true });
    doc.moveDown(0.5);

    if (transactions.length === 0) {
      doc.fontSize(10).text("No transactions in this period.");
    }

    for (const t of transactions) {
      const direction = t.toAccountId === account.id ? "credit" : "debit";
      const sign = direction === "credit" ? "+" : "-";
      doc
        .fontSize(10)
        .text(
          `${new Date(t.createdAt).toISOString().slice(0, 19).replace("T", " ")}  ${t.type.padEnd(10)}  ${sign}${formatCents(
            t.amountCents
          )}`
        );
    }

    doc.end();
  });
}
