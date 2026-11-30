import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";
import { api, ApiError } from "../src/api/client";
import { ResetPassword } from "../src/pages/ResetPassword";

vi.mock("../src/api/client", async () => {
  const actual = await vi.importActual<typeof import("../src/api/client")>("../src/api/client");
  return { ...actual, api: { confirmPasswordReset: vi.fn() } };
});

function renderPage(search: string) {
  return render(
    <MemoryRouter initialEntries={[`/reset-password${search}`]}>
      <Routes>
        <Route path="/reset-password" element={<ResetPassword />} />
        <Route path="/login" element={<div>login page</div>} />
      </Routes>
    </MemoryRouter>
  );
}

describe("ResetPassword page", () => {
  afterEach(() => {
    vi.clearAllMocks();
  });

  it("shows a message instead of a form when the link has no token", () => {
    renderPage("");
    expect(screen.getByText(/No reset token in the link/)).toBeInTheDocument();
  });

  it("resets the password using the token from the URL", async () => {
    vi.mocked(api.confirmPasswordReset).mockResolvedValue(undefined);
    renderPage("?token=abc123");
    const user = userEvent.setup();

    await user.type(screen.getByLabelText("New password"), "newpassword456");
    await user.click(screen.getByRole("button", { name: "Reset password" }));

    await waitFor(() => expect(screen.getByText(/Your password has been changed/)).toBeInTheDocument());
    expect(api.confirmPasswordReset).toHaveBeenCalledWith("abc123", "newpassword456");
  });

  it("shows an error for an invalid or expired token", async () => {
    vi.mocked(api.confirmPasswordReset).mockRejectedValue(new ApiError(400, "Invalid or expired"));
    renderPage("?token=expired");
    const user = userEvent.setup();

    await user.type(screen.getByLabelText("New password"), "newpassword456");
    await user.click(screen.getByRole("button", { name: "Reset password" }));

    await waitFor(() =>
      expect(screen.getByText("This reset link is invalid or has expired.")).toBeInTheDocument()
    );
  });
});
