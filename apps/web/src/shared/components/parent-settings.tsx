import type { FamilyAccount } from "@/shared/utils/family-account";

export type CardProps = {
  /** Missing while the account loads, or when it could not be loaded. */
  account?: FamilyAccount;
  /** Keeps the account the API answered with. */
  keep: (account: FamilyAccount) => void;
};
