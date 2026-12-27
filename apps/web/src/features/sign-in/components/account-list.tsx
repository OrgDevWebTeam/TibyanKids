import { Button } from "@tibyan/ui";
import { fill } from "@/shared/utils/auth-rules";
import { CloseIcon, UserPlusIcon } from "@/shared/components/sign-in-icons";
import type { SavedAccount } from "@/shared/utils/saved-accounts";
import { type AuthText, Avatar } from "./form-basics";

type AccountListProps = {
  t: AuthText;
  accounts: SavedAccount[];
  onPick: (account: SavedAccount) => void;
  onForget: (account: SavedAccount, next?: SavedAccount) => void;
  onUseAnother: () => void;
};

/** The accounts saved on this device: pick one, or forget it. */
export function AccountList({ t, accounts, onPick, onForget, onUseAnother }: AccountListProps) {
  return (
    <>
      <ul className="auth-accounts">
        {accounts.map((account, index) => (
          <li key={account.email} className="auth-tile">
            <button
              type="button"
              className="auth-tile-main"
              data-email={account.email}
              aria-label={fill(t.accountTile, account)}
              onClick={() => onPick(account)}
            >
              <Avatar account={account} />
              {/* The tile shows the name only, as in the design; its label also reads the email. */}
              <span className="auth-account-text">
                <span className="auth-account-name">{account.name}</span>
              </span>
            </button>
            <button
              type="button"
              className="auth-tile-forget"
              aria-label={fill(t.forgetAccount, account)}
              onClick={() => onForget(account, accounts[index + 1] ?? accounts[index - 1])}
            >
              <CloseIcon />
            </button>
          </li>
        ))}
      </ul>
      <Button variant="secondary" fullWidth onClick={onUseAnother}>
        <UserPlusIcon />
        {t.useAnother}
      </Button>
    </>
  );
}
