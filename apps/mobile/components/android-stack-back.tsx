import { useNavigation } from "expo-router";
import { View } from "react-native";
import { BACK_TITLE_GAP, LegacyBackButton } from "@/components/native-ui";

/** H55. */
export function AndroidStackBack({ canGoBack }: { canGoBack?: boolean }) {
  const navigation = useNavigation();
  if (!canGoBack) return null;
  return (
    <View style={{ marginRight: BACK_TITLE_GAP }}>
      <LegacyBackButton onPress={() => navigation.goBack()} />
    </View>
  );
}
