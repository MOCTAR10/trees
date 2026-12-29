import { TitleType } from "../api/client";

export const TITLE_TYPES: TitleType[] = ["CFAD", "PFA", "PGG", "FC"];
const NATIONALS_ONLY: TitleType[] = ["PFA", "PGG"];

interface Holder {
  allowed_title_types?: TitleType[] | null;
  is_national?: boolean | null;
}

/** Types of title an organisation may ask for: those of its profile, PFA and PGG for nationals only. */
export function permittedTypes(holder?: Holder | null): TitleType[] {
  if (!holder || holder.allowed_title_types === undefined) return TITLE_TYPES;
  const allowed = holder.allowed_title_types ?? [];
  return TITLE_TYPES.filter((k) => allowed.includes(k) && !(holder.is_national === false && NATIONALS_ONLY.includes(k)));
}
