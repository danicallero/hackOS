/** H55, #1935 */
import { render, screen } from "@testing-library/react-native";
import { StyleSheet, Text } from "react-native";
import { BACKDROP_INK, InkContext } from "@/components/form-ink";
import { Section, SectionTitle } from "@/components/native-ui";

const heading = (name: string) =>
  StyleSheet.flatten(screen.getByRole("header", { name }).props.style);

it("a heading with a control beside it reads like one without", async () => {
  await render(
    <>
      <Section title="Datos">
        <Text>row</Text>
      </Section>
      <SectionTitle title="Cola" trailing={<Text>filter</Text>} />
    </>,
  );
  const { paddingHorizontal: _a, ...plain } = heading("Datos");
  const { paddingHorizontal: _b, ...beside } = heading("Cola");
  expect(beside).toEqual(plain);
  expect(screen.getByText("filter")).toBeTruthy();
});

it("takes the ink of the wash under it", async () => {
  await render(
    <InkContext.Provider value={BACKDROP_INK}>
      <SectionTitle title="Opciones" />
    </InkContext.Provider>,
  );
  expect(heading("Opciones").color).toBe(BACKDROP_INK.secondaryLabel);
});
