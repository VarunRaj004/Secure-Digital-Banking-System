import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";
import { api } from "../src/api/client";
import { ForgotPassword } from "../src/pages/ForgotPassword";

vi.mock("../src/api/client", async () => {
  const actual = await vi.importActual<typeof import("../src/api/client")>("../src/api/client");
  return { ...actual, api: { requestPasswordReset: vi.fn() } };
});

function renderPage() {
  return render(
    <MemoryRouter initialEntries={["/forgot-password"]}>
      <Routes>
        <Route path="/forgot-password" element={<ForgotPassword />} />
        <Route path="/login" element={<div>login page</div>} />
      </Routes>
    </MemoryRouter>
  );
}

describe("ForgotPassword page", () => {
  afterEach(() => {
    vi.clearAllMocks();
  });

  it("shows the same confirmation whether or not the request succeeds", async () => {
    vi.mocked(api.requestPasswordReset).mockResolvedValue(undefined);
    renderPage();
    const user = userEvent.setup();

    await user.type(screen.getByLabelText("Email"), "alice@example.com");
    await user.click(screen.getByRole("button", { name: "Send reset link" }));

    await waitFor(() =>
      expect(screen.getByText("If that email is registered, a reset link is on its way.")).toBeInTheDocument()
    );
    expect(api.requestPasswordReset).toHaveBeenCalledWith("alice@example.com");
  });

  it("shows the same confirmation even if the request errors", async () => {
    vi.mocked(api.requestPasswordReset).mockRejectedValue(new Error("network down"));
    renderPage();
    const user = userEvent.setup();

    await user.type(screen.getByLabelText("Email"), "nobody@example.com");
    await user.click(screen.getByRole("button", { name: "Send reset link" }));

    await waitFor(() =>
      expect(screen.getByText("If that email is registered, a reset link is on its way.")).toBeInTheDocument()
    );
  });
});
