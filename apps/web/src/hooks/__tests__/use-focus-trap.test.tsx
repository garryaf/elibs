import React from "react";
import { render, screen, fireEvent, act } from "@testing-library/react";
import "@testing-library/jest-dom";
import { useFocusTrap } from "../use-focus-trap";
import { SearchableDropdown } from "@/components/visits/SearchableDropdown";

function TrappedDialog({ onEscape }: { onEscape: () => void }) {
  const ref = useFocusTrap(true, onEscape);
  return (
    <div ref={ref} role="dialog" aria-label="Dialog uji">
      <p>Teks biasa</p>
      <SearchableDropdown
        label="Penyedia"
        placeholder="Pilih penyedia"
        value={null}
        onChange={() => {}}
        fetchOptions={async () => []}
      />
      <button type="button">Simpan</button>
    </div>
  );
}

describe("useFocusTrap", () => {
  it("Escape in an open SearchableDropdown closes only the list, the next Escape closes the dialog", async () => {
    const onEscape = jest.fn();
    render(<TrappedDialog onEscape={onEscape} />);

    await act(async () => {
      fireEvent.click(screen.getByRole("combobox"));
    });
    expect(screen.getByRole("listbox")).toBeInTheDocument();

    fireEvent.keyDown(screen.getByRole("combobox"), { key: "Escape" });
    expect(screen.queryByRole("listbox")).not.toBeInTheDocument();
    expect(onEscape).not.toHaveBeenCalled();

    fireEvent.keyDown(screen.getByRole("combobox"), { key: "Escape" });
    expect(onEscape).toHaveBeenCalledTimes(1);
  });

  it("makes the container focusable and wraps Shift+Tab from it to the last element", () => {
    const onEscape = jest.fn();
    render(<TrappedDialog onEscape={onEscape} />);
    const dialog = screen.getByRole("dialog");

    expect(dialog).toHaveAttribute("tabindex", "-1");
    dialog.focus();
    fireEvent.keyDown(dialog, { key: "Tab", shiftKey: true });
    expect(screen.getByRole("button", { name: "Simpan" })).toHaveFocus();

    fireEvent.keyDown(dialog, { key: "Escape" });
    expect(onEscape).toHaveBeenCalledTimes(1);
  });
});
