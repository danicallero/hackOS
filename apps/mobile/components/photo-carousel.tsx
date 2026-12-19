import { Image } from "expo-image";
import { useState } from "react";
import {
  type ColorValue,
  FlatList,
  Modal,
  ScrollView,
  Text,
  useWindowDimensions,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { FloatingGlassButton } from "@/components/native-ui";
import { loadingImageStyle, useApiImage } from "@/components/person-avatar";
import { RequestFeedback } from "@/components/RequestFeedback";
import { useLocale } from "@/lib/i18n";
import type { ProjectFile } from "@/lib/projects";
import { colors } from "@/theme/colors";
import { type } from "@/theme/tokens";

/**
 * One photo of the viewer: a file the API serves, or a bundled picture on its colour (a person's
 * mascot, which opens like a photo: H7, H55).
 */
export type PhotoCarouselItem = Pick<ProjectFile, "objectKey" | "fileName"> &
  ({ url: string } | { asset: number; background: ColorValue });

function Page({
  photo,
  width,
  height,
}: {
  photo: PhotoCarouselItem;
  width: number;
  height: number;
}) {
  const full = useApiImage("url" in photo ? photo.url : null);
  return (
    <ScrollView
      style={{ height, width }}
      contentContainerStyle={{ height, width }}
      maximumZoomScale={4}
      minimumZoomScale={1}
      centerContent
      showsHorizontalScrollIndicator={false}
      showsVerticalScrollIndicator={false}
    >
      {"asset" in photo ? (
        <View style={{ height, justifyContent: "center", width }}>
          <Image
            source={photo.asset}
            accessibilityLabel={photo.fileName}
            contentFit="cover"
            style={{ backgroundColor: photo.background, height: width, width }}
          />
        </View>
      ) : (
        <>
          {!full.loaded ? <RequestFeedback loading compact /> : null}
          {full.props ? (
            <Image
              {...full.props}
              accessibilityLabel={photo.fileName}
              contentFit="contain"
              style={[{ height, width }, !full.loaded && loadingImageStyle]}
            />
          ) : null}
        </>
      )}
    </ScrollView>
  );
}

/**
 * H16/H18: a photo-list answer full screen, as in Photos: swipe between
 * photos, pinch to zoom one, "2 of 5" above. Photos load from the
 * authenticated file route at full size.
 */
export function PhotoCarousel({
  photos,
  initialIndex,
  onClose,
}: {
  photos: PhotoCarouselItem[];
  initialIndex: number;
  onClose: () => void;
}) {
  const { t } = useLocale();
  const { width, height } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const [index, setIndex] = useState(initialIndex);
  return (
    <Modal
      visible
      animationType="fade"
      presentationStyle="fullScreen"
      onRequestClose={onClose}
      statusBarTranslucent
    >
      {/* The full-screen photo viewer intentionally stays black behind every image. */}
      <View testID="photo-carousel" style={{ backgroundColor: "#000", flex: 1 }}>
        <FlatList
          data={photos}
          horizontal
          pagingEnabled
          showsHorizontalScrollIndicator={false}
          initialScrollIndex={initialIndex}
          getItemLayout={(_, item) => ({ length: width, offset: width * item, index: item })}
          keyExtractor={(photo) => photo.objectKey}
          onMomentumScrollEnd={(event) =>
            setIndex(Math.round(event.nativeEvent.contentOffset.x / width))
          }
          renderItem={({ item }) => <Page photo={item} width={width} height={height} />}
        />
        {photos.length > 1 ? (
          <View
            pointerEvents="none"
            style={{
              alignItems: "center",
              left: 72,
              position: "absolute",
              right: 72,
              top: insets.top + 26,
            }}
          >
            <Text
              style={{
                color: colors.accentText,
                fontSize: type.subhead.fontSize,
                fontWeight: "600",
              }}
            >
              {`${index + 1} / ${photos.length}`}
            </Text>
          </View>
        ) : null}
        <FloatingGlassButton
          top={insets.top + 16}
          side="left"
          icon="xmark"
          colorScheme="dark"
          tintColor={colors.accentText as string}
          accessibilityLabel={t("close")}
          onPress={onClose}
        />
      </View>
    </Modal>
  );
}
