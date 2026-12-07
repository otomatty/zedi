import React from "react";
import { useTranslation } from "react-i18next";
import Container from "@/components/layout/Container";
import { PageHeader } from "@/components/layout/PageHeader";
import { SignedIn, SignedOut } from "@/hooks/auth/useAuth";
import { SignedInMenuContent, SignedOutMenuContent } from "@/components/layout/Header/UnifiedMenu";

const noopClose = () => {};

const Account: React.FC = () => {
  const { t } = useTranslation();

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <PageHeader title={t("nav.account", "Account")} />

      <div className="min-h-0 flex-1 py-6">
        <Container>
          <div
            data-testid="account-page-content"
            className="bg-card border-border mx-auto max-w-md overflow-hidden rounded-lg border shadow-sm"
          >
            <SignedIn>
              <SignedInMenuContent onClose={noopClose} />
            </SignedIn>
            <SignedOut>
              <SignedOutMenuContent onClose={noopClose} />
            </SignedOut>
          </div>
        </Container>
      </div>
    </div>
  );
};

export default Account;
