import { useCallback } from 'react';

type UsePreviewErrorFlowArgs = {
  pendingError: string | null;
  isLoading: boolean;
  setPendingError: (value: string | null) => void;
  handleAutoFixError: (error: string) => void | Promise<void>;
};

export function usePreviewErrorFlow({
  pendingError,
  isLoading,
  setPendingError,
  handleAutoFixError,
}: UsePreviewErrorFlowArgs) {
  const handleCaptureError = useCallback((error: string) => {
    if (isLoading || pendingError === error) return;
    setPendingError(error);
  }, [isLoading, pendingError, setPendingError]);

  const handleDismissError = useCallback(() => {
    setPendingError(null);
  }, [setPendingError]);

  const handleAutoFixWithClear = useCallback((error: string) => {
    setPendingError(null);
    void handleAutoFixError(error);
  }, [handleAutoFixError, setPendingError]);

  return {
    handleAutoFixWithClear,
    handleCaptureError,
    handleDismissError,
  };
}
