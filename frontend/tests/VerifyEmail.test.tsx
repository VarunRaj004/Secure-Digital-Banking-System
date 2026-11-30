import { render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";
import { api } from "../src/api/client";
import { VerifyEmail } from "../src/pages/VerifyEmail";

vi.mock("../src/api/client", async () => {
  const actual = await vi.importActual<typeof import("../src/api/client")>("../src/api/client");
  return { ...actual, api: { verifyEmail: vi.fn() } };
});

function renderPage(search: string) {
  return render(
    <MemoryRouter initialEntries={[`/verify-email${search}`]}>
      <Routes>
        <Route path="/verify-email" element={<VerifyEmail />} />
      </Routes>
    </MemoryRouter>
  );
}

describe("VerifyEmail page", () => {
  afterEach(() => {
    vi.clearAllMocks();
  });

  it("verifies using the token from the URL and shows success", async () => {
    vi.mocked(api.verifyEmail).mockResolvedValue(undefined);
    renderPage("?token=abc123");

    await waitFor(() => expect(screen.getByText("Your email is verified.")).toBeInTheDocument());
    expect(api.verifyEmail).toHaveBeenCalledWith("abc123");
  });

  it("shows an error for an invalid token", async () => {
    vi.mocked(api.verifyEmail).mockRejectedValue(new Error("invalid"));
    renderPage("?token=garbage");

    await waitFor(() =>
      expect(screen.getByText("This verification link is invalid or has expired.")).toBeInTheDocument()
    );
  });

  it("shows an error immediately when there is no token at all", async () => {
    renderPage("");
    await waitFor(() =>
      expect(screen.getByText("This verification link is invalid or has expired.")).toBeInTheDocument()
    );
    expect(api.verifyEmail).not.toHaveBeenCalled();
  });
});
