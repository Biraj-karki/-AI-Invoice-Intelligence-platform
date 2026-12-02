import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { createInvoice } from "@/lib/api";
import type { InvoiceDetail } from "@/lib/types";

import UploadInvoice from "./UploadInvoice";

const { push } = vi.hoisted(() => ({ push: vi.fn() }));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push }),
}));

vi.mock("@/lib/api", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/api")>();
  return { ...actual, createInvoice: vi.fn() };
});

const CREATED_INVOICE: InvoiceDetail = {
  id: 42,
  vendor_name: "Acme Supplies",
  invoice_number: "INV-42",
  invoice_date: "2026-10-15",
  currency: "NPR",
  total_amount: "6130.25",
  status: "extracted",
  created_at: "2026-12-02T00:00:00Z",
  subtotal: "5425.00",
  tax_amount: "705.25",
  source_filename: "invoice.pdf",
  stored_path: null,
  duplicate_of_id: null,
  duplicate_match: null,
  issues: [],
  line_items: [],
};

beforeEach(() => {
  push.mockReset();
  vi.mocked(createInvoice).mockReset();
});

describe("UploadInvoice", () => {
  it("clears the loading state after a successful upload", async () => {
    vi.mocked(createInvoice).mockResolvedValue(CREATED_INVOICE);
    const user = userEvent.setup();
    const { container } = render(<UploadInvoice />);
    const input = container.querySelector<HTMLInputElement>('input[type="file"]');

    if (input === null) throw new Error("File input was not rendered.");
    fireEvent.change(input, {
      target: {
        files: [new File(["invoice"], "invoice.pdf", { type: "application/pdf" })],
      },
    });
    await user.click(screen.getByRole("button", { name: "Extract and save" }));

    await waitFor(() => expect(push).toHaveBeenCalledWith("/invoices/42"));
    expect(await screen.findByRole("button", { name: "Choose a PDF" })).toBeVisible();
    expect(screen.queryByText(/elapsed/)).not.toBeInTheDocument();
  });
});
