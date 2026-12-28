import { describe, expect, it } from "vitest";
import { notificationIds } from "./notification-destinations";

describe("notificationIds (H50, H51)", () => {
  it("reads the ids beside the vars, inside them and in a push's flat data", () => {
    expect(notificationIds({ entryId: 1, vars: { challengeId: 2 } })).toEqual({
      entryId: 1,
      challengeId: 2,
    });
    expect(notificationIds({ category: "helpdesk", requestId: 9 })).toEqual({ requestId: 9 });
  });

  it("lets nothing else through", () => {
    expect(
      notificationIds({
        actorId: 3,
        requestId: "9",
        roomId: -1,
        vars: { decisionDetails: "https://hackos.test/#token=secret", entryId: 0 },
      }),
    ).toEqual({});
    expect(notificationIds(null)).toEqual({});
  });
});
