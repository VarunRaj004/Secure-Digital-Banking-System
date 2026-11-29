import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";
import { AuthProvider } from "../src/auth/AuthContext";
import { api, ApiError } from "../src/api/client";
import { Login } from "../src/pages/Login";

vi.mock("../src/api/client", async () => {
  const actual = await vi.importActual<typeof import("../src/api/client")>("../src/api/client");
  return {
    ...actual,
    api: {
      refresh: vi.fn().mockResolvedValue(null),
      logout: vi.fn().mockResolvedValue(undefined),
      login: vi.fn(),
    },
  };
});

function renderLogin() {
  return render(
    <AuthProvider>
      <MemoryRouter initialEntries={["/login"]}>
        <Routes>
          <Route path="/login" element={<Login />} />
          <Route path="/dashboard" element={<div>dashboard page</div>} />
        </Routes>
      </MemoryRouter>
    </AuthProvider>
  );
}

describe("Login page", () => {
  afterEach(() => {
    vi.clearAllMocks();
  });

  it("logs in and navigates to the dashboard on success", async () => {
    vi.mocked(api.login).mockResolvedValue({ token: "fake-jwt" });
    renderLogin();
    const user = userEvent.setup();

    await user.type(screen.getByLabelText("Email"), "alice@example.com");
    await user.type(screen.getByLabelText("Password"), "password123");
    await user.click(screen.getByRole("button", { name: "Log in" }));

    await waitFor(() => expect(screen.getByText("dashboard page")).toBeInTheDocument());
    expect(api.login).toHaveBeenCalledWith("alice@example.com", "password123");
  });

  it("shows an error message on invalid credentials, without navigating", async () => {
    vi.mocked(api.login).mockRejectedValue(new ApiError(401, "Invalid credentials"));
    renderLogin();
    const user = userEvent.setup();

    await user.type(screen.getByLabelText("Email"), "alice@example.com");
    await user.type(screen.getByLabelText("Password"), "wrongpassword");
    await user.click(screen.getByRole("button", { name: "Log in" }));

    await waitFor(() => expect(screen.getByText("Invalid email or password.")).toBeInTheDocument());
    expect(screen.queryByText("dashboard page")).not.toBeInTheDocument();
  });
});
