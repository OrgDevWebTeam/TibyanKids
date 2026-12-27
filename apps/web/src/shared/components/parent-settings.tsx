import type { FamilyAccount } from "@/shared/utils/family-account";

// Parent profile's settings (Figma "Parent Dashboard", section 8 · Parent Profile, with its
// Editing frames; docs/contracts/parent-settings.md): Personal information and its edit form,
// Safety and security (the password) and Notifications. The design has no frame for changing the
// password, so that pop-up follows Delete profile's (noted for Ola).

export type CardProps = {
  /** Missing while the account loads, or when it could not be loaded. */
  account?: FamilyAccount;
  /** Keeps the account the API answered with. */
  keep: (account: FamilyAccount) => void;
};
