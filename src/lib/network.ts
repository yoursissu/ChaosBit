import { useEffect, useState } from "react";

export type NetworkKind = "wifi" | "cellular" | "ethernet" | "unknown";

interface NetworkInformationLike extends EventTarget {
  type?: string;
  effectiveType?: string;
  saveData?: boolean;
  downlink?: number;
}

export interface NetworkState {
  kind: NetworkKind;
  effectiveType: string;
  saveData: boolean;
  online: boolean;
}

function connection(): NetworkInformationLike | undefined {
  const nav = navigator as Navigator & {
    connection?: NetworkInformationLike;
    mozConnection?: NetworkInformationLike;
    webkitConnection?: NetworkInformationLike;
  };
  return nav.connection ?? nav.mozConnection ?? nav.webkitConnection;
}

export function readNetwork(): NetworkState {
  const conn = connection();
  const raw = conn?.type;
  const kind: NetworkKind =
    raw === "wifi" || raw === "cellular" || raw === "ethernet" ? raw : "unknown";
  return {
    kind,
    effectiveType: conn?.effectiveType ?? "unknown",
    saveData: conn?.saveData ?? false,
    online: typeof navigator.onLine === "boolean" ? navigator.onLine : true,
  };
}

/** Live network state: connection type, effective speed class and Data Saver. */
export function useNetwork(): NetworkState {
  const [state, setState] = useState<NetworkState>(readNetwork);

  useEffect(() => {
    const conn = connection();
    const update = () => setState(readNetwork());
    update();
    window.addEventListener("online", update);
    window.addEventListener("offline", update);
    conn?.addEventListener("change", update);
    return () => {
      window.removeEventListener("online", update);
      window.removeEventListener("offline", update);
      conn?.removeEventListener("change", update);
    };
  }, []);

  return state;
}

export function networkLabel(net: NetworkState): string {
  if (!net.online) return "Offline";
  if (net.kind === "wifi") return "Wi-Fi";
  if (net.kind === "ethernet") return "Ethernet";
  if (net.kind === "cellular") return `Mobile data${net.effectiveType !== "unknown" ? ` · ${net.effectiveType.toUpperCase()}` : ""}`;
  return `Connection${net.effectiveType !== "unknown" ? ` · ${net.effectiveType.toUpperCase()}` : ""}`;
}
