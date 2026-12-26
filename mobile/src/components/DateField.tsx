import React from "react";

import { fr } from "../i18n/fr";
import { FormField } from "../screens/ministry/FormSheet";
import { maskDate } from "../utils/dates";

export interface DateFieldProps {
  label: string;
  /** "JJ/MM/AAAA", possibly still being typed. */
  value: string;
  onChange: (value: string) => void;
  testID?: string;
}

/** A day typed in French order; the browser version opens its calendar. */
export default function DateField({ label, value, onChange, testID }: DateFieldProps) {
  return (
    <FormField
      testID={testID}
      label={label}
      value={value}
      onChangeText={(text) => onChange(maskDate(text))}
      placeholder={fr.cert.datePlaceholder}
      keyboardType="number-pad"
      maxLength={10}
    />
  );
}
