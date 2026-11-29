import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";
import { api, ApiError } from "../src/api/client";
import { Register } from "../src/pages/Register";

vi.mock("../src/api/client", async () => {
  const actual = await vi.importActual<typeof import("../src/api/client")>("../src/api/client");
  return { ...actual, api: { register: vi.fn() } };
});

function renderRegister() {
  return render(
    <MemoryRouter initialEntries={["/register"]}>
      <Routes>
        <Route path="/register" element={<Register />} />
        <Route path="/login" element={<div>login page</div>} />
      </Routes>
    </MemoryRouter>
  );
}

describe("Register page", () => {
  afterEach(() => {
    vi.clearAllMocks();
  });

  it("registers and navigates to login on success", async () => {
    vi.mocked(api.register).mockResolvedValue({ id: "1", email: "bob@example.com", role: "customer" });
    renderRegister();
    const user = userEvent.setup();

    await user.type(screen.getByLabelText("Email"), "bob@example.com");
    await user.type(screen.getByLabelText("Password"), "password123");
    await user.click(screen.getByRole("button", { name: "Register" }));

    await waitFor(() => expect(screen.getByText("login page")).toBeInTheDocument());
  });

  it("shows a specific message for a duplicate email", async () => {
    vi.mocked(api.register).mockRejectedValue(new ApiError(409, "Email already registered"));
    renderRegister();
    const user = userEvent.setup();

    await user.type(screen.getByLabelText("Email"), "bob@example.com");
    await user.type(screen.getByLabelText("Password"), "password123");
    await user.click(screen.getByRole("button", { name: "Register" }));

    await waitFor(() => expect(screen.getByText("That email is already registered.")).toBeInTheDocument());
  });
});
