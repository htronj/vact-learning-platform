import { createContext, useContext, type ReactNode } from 'react';
import {
  useAccountIdentity,
  type AccountIdentity,
} from './use-account-identity';

const AccountContext = createContext<AccountIdentity | null | undefined>(
  undefined,
);

function LiveAccountProvider({ children }: { children: ReactNode }) {
  const account = useAccountIdentity();
  return (
    <AccountContext.Provider value={account}>
      {children}
    </AccountContext.Provider>
  );
}

export function AccountProvider({
  children,
  override,
  hasOverride = false,
}: {
  children: ReactNode;
  override?: AccountIdentity | null;
  hasOverride?: boolean;
}) {
  if (hasOverride) {
    return (
      <AccountContext.Provider value={override}>
        {children}
      </AccountContext.Provider>
    );
  }
  return <LiveAccountProvider>{children}</LiveAccountProvider>;
}

export function useAccount() {
  return useContext(AccountContext);
}
