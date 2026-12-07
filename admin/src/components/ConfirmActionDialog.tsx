import { useState, useCallback } from "react";
import { useTranslation } from "react-i18next";
import {
  AlertDialog,
  AlertDialogContent,
  AlertDialogHeader,
  AlertDialogFooter,
  AlertDialogTitle,
  AlertDialogDescription,
  AlertDialogCancel,
  AlertDialogAction,
  Input,
  Label,
} from "@zedi/ui";
import { cn } from "@zedi/ui/lib/utils";

export interface ConfirmActionDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description: string;
  confirmLabel?: string;
  destructive?: boolean;
  loading?: boolean;
  /** 設定すると、この文字列を入力するまで確認ボタンが無効になる。 */
  confirmPhrase?: string;
  confirmPhraseLabel?: string;
  onConfirm: () => void;
  children?: React.ReactNode;
}

export function ConfirmActionDialog({
  open,
  onOpenChange,
  title,
  description,
  confirmLabel,
  destructive = false,
  loading = false,
  confirmPhrase,
  confirmPhraseLabel,
  onConfirm,
  children,
}: ConfirmActionDialogProps) {
  const { t } = useTranslation();
  const resolvedConfirmLabel = confirmLabel ?? t("common.confirm");
  const [phraseInput, setPhraseInput] = useState("");

  // ダイアログ閉じ時に確認フレーズ入力をリセット / Reset phrase input when dialog closes
  const handleOpenChange = useCallback(
    (nextOpen: boolean) => {
      if (!nextOpen) {
        setPhraseInput("");
      }
      onOpenChange(nextOpen);
    },
    [onOpenChange],
  );

  const phraseMatches = !confirmPhrase || phraseInput === confirmPhrase;
  const canConfirm = phraseMatches && !loading;

  const handleConfirm = () => {
    if (!canConfirm) return;
    setPhraseInput("");
    onConfirm();
  };

  return (
    <AlertDialog open={open} onOpenChange={handleOpenChange}>
      <AlertDialogContent className="sm:max-w-[425px]">
        <AlertDialogHeader>
          <AlertDialogTitle>{title}</AlertDialogTitle>
          <AlertDialogDescription>{description}</AlertDialogDescription>
        </AlertDialogHeader>

        {(children || confirmPhrase) && (
          <div className="grid gap-4 py-2">
            {children}
            {confirmPhrase && (
              <div className="grid gap-2">
                <Label htmlFor="confirm-phrase-input">
                  {confirmPhraseLabel ??
                    t("common.confirmPhraseDefault", { phrase: confirmPhrase })}
                </Label>
                <Input
                  id="confirm-phrase-input"
                  value={phraseInput}
                  onChange={(e) => setPhraseInput(e.target.value)}
                  placeholder={confirmPhrase}
                  autoComplete="off"
                />
              </div>
            )}
          </div>
        )}

        <AlertDialogFooter>
          <AlertDialogCancel disabled={loading}>{t("common.cancel")}</AlertDialogCancel>
          <AlertDialogAction
            className={cn(
              destructive && "bg-destructive text-destructive-foreground hover:bg-destructive/90",
            )}
            disabled={!canConfirm}
            onClick={(e) => {
              // AlertDialogAction は自動的にダイアログを閉じるため、
              // ローディング中やフレーズ不一致時は閉じないようにする
              // Prevent auto-close when disabled
              if (!canConfirm) {
                e.preventDefault();
                return;
              }
              handleConfirm();
            }}
          >
            {loading ? t("common.processing") : resolvedConfirmLabel}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
