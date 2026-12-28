import userEvent from "@testing-library/user-event";
import { act } from "react";
import { describe, expect, it, vi } from "vitest";
import { useAppForm } from "@/hooks/use-app-form";
import { setupReactRoot } from "@/test/react-root";

const dom = setupReactRoot();

function Demo() {
  const form = useAppForm<{ code: string }>({ defaultValues: { code: "" } });
  return (
    <form onSubmit={form.handleSubmit(() => {})}>
      <input
        aria-label="code"
        {...form.register("code", {
          required: "required",
          pattern: { value: /^\d+$/, message: "digits" },
        })}
      />
      <p>{form.formState.errors.code?.message}</p>
      <button type="submit">send</button>
    </form>
  );
}

describe("useAppForm (H72)", () => {
  it("checks the format on leaving and what is missing on submit", async () => {
    const user = userEvent.setup();
    await act(async () => dom.root.render(<Demo />));
    const input = dom.container.querySelector("input")!;
    const message = () => dom.container.querySelector("p")?.textContent;

    await act(async () => user.click(input));
    await act(async () => user.tab());
    expect(message()).toBe("");

    await act(async () => user.type(input, "a"));
    await act(async () => user.tab());
    await vi.waitFor(() => expect(message()).toBe("digits"));

    await act(async () => user.clear(input));
    await act(async () => user.tab());
    await vi.waitFor(() => expect(message()).toBe(""));

    await act(async () => user.click(dom.container.querySelector("button")!));
    await vi.waitFor(() => expect(message()).toBe("required"));
  });
});
