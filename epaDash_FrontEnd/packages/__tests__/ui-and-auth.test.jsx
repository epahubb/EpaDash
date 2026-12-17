import { describe, it, expect, beforeEach } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { Button, Card, Alert, ForbiddenState } from "@epadash/ui";
import { TokenManager, useAuthStore } from "@epadash/auth";

describe("In-Memory Auth Session Store", () => {
  beforeEach(() => {
    useAuthStore.getState().logout();
    localStorage.clear();
  });

  it("stores access token in memory only and never writes tokens to localStorage", () => {
    useAuthStore.getState().login(
      { id: "u1", email: "user@epadash.com", name: "Test User", role: "customer" },
      { accessToken: "mem_access_123", expiresAt: Date.now() + 60_000 }
    );

    expect(TokenManager.getAccessToken()).toBe("mem_access_123");
    expect(useAuthStore.getState().isAuthenticated).toBe(true);
    expect(localStorage.length).toBe(0);

    useAuthStore.getState().logout();
    expect(TokenManager.getAccessToken()).toBeNull();
    expect(useAuthStore.getState().isAuthenticated).toBe(false);
  });
});

describe("Shared UI Primitives", () => {
  it("renders Button, Card, Alert, and ForbiddenState cleanly", () => {
    let clicked = false;
    render(
      <MemoryRouter>
        <Card>
          <Alert variant="warning" title="Notice" message="Check status" />
          <Button onClick={() => (clicked = true)}>Continue</Button>
          <ForbiddenState />
        </Card>
      </MemoryRouter>
    );

    expect(screen.getByText("Notice")).toBeInTheDocument();
    expect(screen.getByText("Access Forbidden")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Continue" }));
    expect(clicked).toBe(true);
  });
});

