# Mobile testing and builds

## UI testing

`test/ui/` contains fast React Native Testing Library flows
rendered through `renderMobile`, including the shared H4 sign-in contract.
`renderMobile` (`test/ui/render.tsx`) wraps every screen in a
`GestureHandlerRootView` and a `SafeAreaProvider` with fixed test insets, so
components using `useSafeAreaInsets()` or gesture-handler's
`GestureDetector`/`Swipeable` don't need a per-test workaround. `jest.setup.js`
mocks `react-native-reanimated`, `react-native-worklets` and
`react-native-gesture-handler` at the root — real gesture recognition and
worklet scheduling aren't meaningful under jest, so `Gesture`/`GestureDetector`
are no-op pass-throughs and `Swipeable` renders its `renderLeftActions`/
`renderRightActions` statically instead of waiting for a simulated drag.
Cross-surface hooks come from `@hackos/shared/ui-test-ids` and are wired to
web `data-testid` and native `testID` attributes. Detox scenarios in
`e2e/mobile/` cover the same contract against a built simulator/emulator app;
run them with the root `test:ui:native` commands described in
[`docs/testing/ui-testing.md`](../testing/ui-testing.md). Neither layer proves what a screen
*looks* like, so a PR that changes a screen's appearance also carries
screenshots from a running simulator — see
[`docs/testing/ui-testing.md`](../testing/ui-testing.md) § Screenshots on UI PRs for the
build/drive/capture recipe and the local-port and
`hasEventAccess` traps that eat time on the first attempt.

Native UI fixtures exercise the screen contract and autosave concurrency;
they are not device screenshots or proof of native toolbar behavior.

## Builds and coverage docs

For development builds, prebuild/CNG, EAS profiles, signing, certificates,
store assets, submission, and the release checklist, see
[`mobile/release.md`](release.md).
The browser/native UI test framework and device prerequisites are in
[`ui-testing.md`](../testing/ui-testing.md).

The pre-pilot Detox fixture and complete critical-flow command are documented
there. Device coverage drives accreditation, meals, and recordable activities
through stable IDs from `@hackos/shared/ui-test-ids`; ordinary CI remains on
the hardware-free native screen suite.

Read/loading/error/refresh coverage by route and embedded sheet is recorded in
[Mobile surface states](surface-states.md).

`expo-network` is installed as a required peer of `@better-auth/expo`; it
lets the auth client refresh session state when the device regains network
connectivity. As with every native dependency change, an existing dev client
must be rebuilt rather than only reloading its JavaScript bundle.
