import { expect, test } from "./fixtures";

test.describe("sign-in UI contract", () => {
  test("uses native credential field types and autocomplete", async ({ signIn }) => {
    await signIn.open();

    await expect(signIn.email).toHaveAttribute("type", "email");
    await expect(signIn.email).toHaveAttribute("autocomplete", "email");
    await expect(signIn.password).toHaveAttribute("type", "password");
    await expect(signIn.password).toHaveAttribute("autocomplete", "current-password");
    await expect(signIn.submit).toBeEnabled();
  });
});
