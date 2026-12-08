/**
 * Connection to the MCP host (Claude, ChatGPT, …) through the MCP Apps SDK, plus a preview
 * mode for development: when window.__FELLOW_PREVIEW__ holds a view payload, the UI renders
 * it without a host.
 */
import { App, applyDocumentTheme, applyHostFonts, applyHostStyleVariables, type McpUiHostContext } from "@modelcontextprotocol/ext-apps";

export interface ToolResult {
  isError?: boolean;
  text: string;
  structured?: Record<string, unknown>;
}

export interface HostInfo {
  displayMode: "inline" | "fullscreen" | "pip";
  canFullscreen: boolean;
  locale: string;
  timeZone?: string;
  platform?: "web" | "desktop" | "mobile";
  maxHeight?: number;
}

export interface BridgeEvents {
  onResult: (result: ToolResult) => void;
  onCancelled: () => void;
  onHost: (host: HostInfo) => void;
}

declare global {
  interface Window {
    __FELLOW_PREVIEW__?: { view: Record<string, unknown>; theme?: "light" | "dark"; locale?: string };
  }
}

export interface Bridge {
  app: App | null;
  sendMessage(text: string): Promise<void>;
  setDisplayMode(mode: "inline" | "fullscreen"): Promise<void>;
}

function toResult(r: { isError?: boolean; content?: unknown[]; structuredContent?: Record<string, unknown> }): ToolResult {
  const text = (r.content ?? [])
    .map((c) => (c && typeof c === "object" && (c as { type?: string }).type === "text" ? (c as { text: string }).text : ""))
    .join("\n");
  return { isError: r.isError, text, structured: r.structuredContent };
}

function hostInfo(ctx: McpUiHostContext | undefined): HostInfo {
  const modes = (ctx?.availableDisplayModes as string[] | undefined) ?? [];
  const dims = ctx?.containerDimensions as { maxHeight?: number; height?: number } | undefined;
  return {
    displayMode: (ctx?.displayMode as HostInfo["displayMode"]) ?? "inline",
    canFullscreen: modes.includes("fullscreen"),
    locale: (ctx?.locale as string) || navigator.language || "en-US",
    timeZone: ctx?.timeZone as string | undefined,
    platform: ctx?.platform as HostInfo["platform"],
    maxHeight: dims?.maxHeight,
  };
}

function applyHostLook(ctx: McpUiHostContext | undefined) {
  if (!ctx) return;
  if (ctx.theme) applyDocumentTheme(ctx.theme as "light" | "dark");
  const styles = ctx.styles as { variables?: Record<string, string>; css?: { fonts?: string } } | undefined;
  if (styles?.variables) applyHostStyleVariables(styles.variables as never);
  if (styles?.css?.fonts) applyHostFonts(styles.css.fonts);
}

export async function connect(events: BridgeEvents): Promise<Bridge> {
  const preview = window.__FELLOW_PREVIEW__;
  if (preview) {
    applyDocumentTheme(preview.theme ?? "light");
    events.onHost({ displayMode: "inline", canFullscreen: true, locale: preview.locale ?? "en-US", platform: "desktop" });
    queueMicrotask(() => events.onResult({ text: "", structured: preview.view }));
    const log = (what: string, data: unknown) => console.info(`[preview] ${what}`, data);
    return {
      app: null,
      sendMessage: async (text) => log("sendMessage", text),
      setDisplayMode: async (mode) => log("displayMode", mode),
    };
  }

  const app = new App({ name: "fellow-brew-mcp", version: "0.5.0" }, { availableDisplayModes: ["inline", "fullscreen"] }, { autoResize: true });
  app.ontoolresult = (params) => events.onResult(toResult(params as never));
  app.ontoolcancelled = () => events.onCancelled();
  app.onhostcontextchanged = (params) => {
    applyHostLook(params as McpUiHostContext);
    events.onHost(hostInfo(app.getHostContext()));
  };
  await app.connect();
  const ctx = app.getHostContext();
  applyHostLook(ctx);
  events.onHost(hostInfo(ctx));

  return {
    app,
    sendMessage: async (text) => {
      await app.sendMessage({ role: "user", content: [{ type: "text", text }] });
    },
    setDisplayMode: async (mode) => {
      await app.requestDisplayMode({ mode });
    },
  };
}
