import { CalendarDays } from "lucide-react-native";
import React, { useRef } from "react";
import { Pressable, View } from "react-native";

import { frDate } from "../design/format";
import { useTheme } from "../design/ThemeProvider";
import { fr } from "../i18n/fr";
import { FormField } from "../screens/ministry/FormSheet";
import { isoFromFr, maskDate } from "../utils/dates";
import type { DateFieldProps } from "./DateField";

/** A day typed in French order whatever the language of the browser, or chosen in its calendar. */
export default function DateField({ label, value, onChange, testID }: DateFieldProps) {
  const th = useTheme();
  const picker = useRef<HTMLInputElement>(null);
  return (
    <View>
      <FormField
        testID={testID}
        label={label}
        value={value}
        onChangeText={(text) => onChange(maskDate(text))}
        placeholder={fr.cert.datePlaceholder}
        maxLength={10}
      />
      <input
        ref={picker}
        type="date"
        tabIndex={-1}
        aria-hidden
        value={isoFromFr(value) ?? ""}
        onChange={(e) => onChange(frDate(e.target.value))}
        style={{ position: "absolute", right: 0, bottom: 0, width: 48, height: 48, opacity: 0, pointerEvents: "none" }}
      />
      <Pressable
        testID={testID ? `${testID}-calendar` : undefined}
        onPress={() => picker.current?.showPicker()}
        accessibilityRole="button"
        accessibilityLabel={`${fr.cert.calendar} : ${label}`}
        style={{ position: "absolute", right: 0, bottom: 0, width: 48, height: 48, alignItems: "center", justifyContent: "center" }}
      >
        <CalendarDays size={18} color={th.c.olive} strokeWidth={1.8} />
      </Pressable>
    </View>
  );
}
