export {};
import type { NativeAISettings } from "@/lib/ai-settings-types";
declare global {
  type DesktopAction =
    | "new"
    | "import"
    | "save-project"
    | "export-pdf"
    | "export-docx"
    | "undo"
    | "redo"
    | "fit"
    | "zoom-in"
    | "zoom-out"
    | "assistant"
    | "shortcuts"
    | "source"
    | "ai-settings";
  interface Window {
    atelierDesktop?: {
      isDesktop: true;
      platform: string;
      version: string;
      ai: NativeAISettings;
      storage: (
        operation: string,
        args?: Record<string, unknown>,
      ) => Promise<unknown>;
      saveFile: (file: {
        name: string;
        mime: string;
        bytes: ArrayBuffer;
      }) => Promise<{ canceled: boolean; path?: string }>;
      copyText: (text: string) => Promise<boolean>;
      onMenuAction: (callback: (action: DesktopAction) => void) => () => void;
      onBeforeClose: (callback: () => Promise<void>) => () => void;
    };
  }
}
