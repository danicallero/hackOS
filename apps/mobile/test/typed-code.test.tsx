import { fireEvent, render } from "@testing-library/react-native";
import { Alert, type AlertButton } from "react-native";
import { ScannerCodeCard } from "@/components/scanner-code-card";
import { ScannerCodeEntry } from "@/components/scanner-code-entry.ios";

jest.mock("@/lib/i18n", () => ({ useLocale: () => ({ t: (key: string) => key }) }));
jest.mock("@/lib/router-tabs-inset", () => ({ useRouterTabBarBottomInset: () => 0 }));

const TICKET = "q7Zt_x3VbLk-9aYwErT2uIoP5sDfGhJ1mNcXz8QeRtY";
const TAG_LINK = "https://event.example/s/STAND-0123456789ABCDEF";

const CODES = [
  ["a badge in lower case", " badge-50 ", "BADGE-50"],
  ["a hardware UID", "04ab12cd34ef56", "04AB12CD34EF56"],
  ["a UID with colons", "04:ab:12:cd:34:ef:56", "04AB12CD34EF56"],
  ["a UID with spaces", "04 ab 12 cd 34 ef 56", "04AB12CD34EF56"],
  ["a company tag", "stand-0123456789abcdef", "STAND-0123456789ABCDEF"],
  ["a ticket", ` ${TICKET}\n`, TICKET],
  ["a company tag link", TAG_LINK, TAG_LINK],
] as const;

async function typeOnIos(value: string) {
  const prompt = jest.spyOn(Alert, "prompt").mockImplementation(() => {});
  const onValue = jest.fn();
  await render(<ScannerCodeEntry visible onValue={onValue} onClose={jest.fn()} />);
  const submit = (prompt.mock.calls[0]?.[2] as AlertButton[])[1];
  (submit?.onPress as (value?: string) => void)(value);
  return onValue;
}

async function typeOnAndroid(value: string) {
  const onValue = jest.fn();
  const view = await render(<ScannerCodeCard visible onValue={onValue} onClose={jest.fn()} />);
  const field = view.getByLabelText("scannerManualEntryTitle");
  await fireEvent.changeText(field, value);
  await fireEvent(field, "submitEditing");
  return onValue;
}

afterEach(() => jest.restoreAllMocks());

describe.each([
  ["iOS", typeOnIos],
  ["Android", typeOnAndroid],
])("a code typed on %s (H22, H24, H25, H26)", (_platform, type) => {
  it.each(CODES)("sends %s as the server stores it", async (_name, typed, sent) => {
    expect(await type(typed)).toHaveBeenCalledWith(sent);
  });
});
