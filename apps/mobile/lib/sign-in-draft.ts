let email = "";

/**
 * The sign-in email is still there after the password-reset step, which unmounts the screen.
 * The password is never kept outside the native field (H4, H55).
 */
export function getSignInEmailDraft(): string {
  return email;
}

export function setSignInEmailDraft(value: string): void {
  email = value;
}
