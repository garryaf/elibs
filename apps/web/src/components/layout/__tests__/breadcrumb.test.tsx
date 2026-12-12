import { render, screen } from "@testing-library/react";
import "@testing-library/jest-dom";
import { Breadcrumb } from "../breadcrumb";

let mockPathname = "/dashboard";
jest.mock("next/navigation", () => ({
  usePathname: () => mockPathname,
}));

describe("layout Breadcrumb", () => {
  it("labels segments, shortens generated ids and marks the last crumb as current", () => {
    mockPathname = "/dashboard/patients/3f2a1b4c-1234-5678-9abc-def012345678/insurance";
    render(<Breadcrumb />);

    expect(screen.getAllByRole("navigation", { name: "Breadcrumb" })).toHaveLength(1);
    expect(screen.getByRole("link", { name: "Pasien" })).toHaveAttribute("href", "/dashboard/patients");
    expect(screen.getByRole("link", { name: "3f2a1b4c…" })).toHaveAttribute(
      "href",
      "/dashboard/patients/3f2a1b4c-1234-5678-9abc-def012345678"
    );
    expect(screen.getByText("Asuransi")).toHaveAttribute("aria-current", "page");
  });

  it("keeps short unknown segments as they are", () => {
    mockPathname = "/dashboard/settings/custom";
    render(<Breadcrumb />);

    expect(screen.getByText("custom")).toHaveAttribute("aria-current", "page");
  });
});
