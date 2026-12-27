import { CameraView, useCameraPermissions } from "expo-camera";
import React, { useEffect, useRef, useState } from "react";
import { View } from "react-native";

import { makeStyles, useTheme } from "../design/ThemeProvider";
import { Button, Txt } from "../design/ui";
import { fr } from "../i18n/fr";
import { lightSize } from "../utils/photoSize";

const t = fr.livePhoto;

interface Props {
  hint: string;
  onPhoto: (uri: string) => void;
  onClose: () => void;
  testID?: string;
}

/** Full-screen camera taking one photo, light enough for a forest network; no gallery. */
export default function LivePhoto({ hint, onPhoto, onClose, testID }: Props) {
  const s = useStyles();
  const theme = useTheme();
  const [permission, requestPermission] = useCameraPermissions();
  const camera = useRef<CameraView>(null);
  const [ready, setReady] = useState(false);
  const [size, setSize] = useState<string | undefined>();
  const [taking, setTaking] = useState(false);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    if (permission && !permission.granted && permission.canAskAgain !== false) void requestPermission();
  }, [permission, requestPermission]);

  const onReady = async () => {
    try {
      setSize(lightSize((await camera.current?.getAvailablePictureSizesAsync()) ?? []));
    } catch {
      setSize(undefined);
    }
    setReady(true);
  };

  const take = async () => {
    if (!camera.current || taking) return;
    setTaking(true);
    setFailed(false);
    try {
      const photo = await camera.current.takePictureAsync({ quality: 0.5, imageType: "jpg" });
      if (photo?.uri) onPhoto(photo.uri);
      else setFailed(true);
    } catch {
      setFailed(true);
    } finally {
      setTaking(false);
    }
  };

  const granted = !!permission?.granted;
  return (
    <View style={s.screen} testID={testID}>
      {granted ? <CameraView ref={camera} style={s.fill} facing="back" pictureSize={size} onCameraReady={() => void onReady()} /> : null}
      <View style={[s.bar, { paddingBottom: theme.space.xl }]}>
        <Txt variant="small" style={s.text}>
          {failed ? t.failed : granted ? hint : t.noCamera}
        </Txt>
        {granted ? <Button testID="live-photo-take" label={t.take} loading={taking} disabled={!ready || taking} onPress={() => void take()} /> : null}
        <Button testID="live-photo-close" label={t.cancel} variant="secondary" compact onPress={onClose} style={s.cancel} />
      </View>
    </View>
  );
}

const useStyles = makeStyles((th) => ({
  screen: { position: "absolute", top: 0, left: 0, right: 0, bottom: 0, backgroundColor: "#000" },
  fill: { position: "absolute", top: 0, left: 0, right: 0, bottom: 0 },
  bar: {
    position: "absolute",
    left: 0,
    right: 0,
    bottom: 0,
    padding: th.space.lg,
    gap: th.space.sm,
    backgroundColor: "rgba(0,0,0,0.6)",
    alignItems: "center",
  },
  cancel: { backgroundColor: th.c.surface },
  text: { color: "#FFFFFF", textAlign: "center" },
}));
