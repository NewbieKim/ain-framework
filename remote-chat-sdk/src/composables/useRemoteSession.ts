import { computed, onBeforeUnmount, ref } from "vue";
import type { RemoteApiClient } from "../services/remoteApi";
import type {
  RemoteConnectionStatus,
  RemotePageContext,
  RemoteProviderProps,
  RemoteSession,
} from "../types";

const HEARTBEAT_INTERVAL_MS = 15000;

export function useRemoteSession(
  apiClient: RemoteApiClient,
  props: RemoteProviderProps,
) {
  const session = ref<RemoteSession>();
  const status = ref<RemoteConnectionStatus>("idle");
  const errorMessage = ref("");
  const clientId = props.clientId ?? createClientId();
  let heartbeatTimer: ReturnType<typeof globalThis.setInterval> | undefined;

  const sessionId = computed(() => session.value?.sessionId);

  async function createSession() {
    status.value = session.value ? "reconnecting" : "creatingSession";
    errorMessage.value = "";

    try {
      const pageContext = props.pageContextProvider();
      const toolSnapshot = await createToolSnapshot(pageContext);
      const created = await apiClient.createSession({
        clientId,
        pageKey: pageContext.pageKey,
        pageTitle: pageContext.pageTitle,
        toolSnapshot,
      });

      session.value = created;
      status.value = created.connectionStatus;
      startHeartbeat();
    } catch (error) {
      status.value = "error";
      errorMessage.value = error instanceof Error ? error.message : String(error);
    }
  }

  async function refreshTools() {
    if (!session.value) {
      return;
    }

    const pageContext = props.pageContextProvider();
    const toolSnapshot = await createToolSnapshot(pageContext);
    await apiClient.updateTools(session.value.sessionId, {
      toolSnapshot,
    });
  }

  function startHeartbeat() {
    stopHeartbeat();
    heartbeatTimer = globalThis.setInterval(() => {
      void heartbeat();
    }, HEARTBEAT_INTERVAL_MS);
  }

  async function heartbeat() {
    if (!session.value) {
      return;
    }

    try {
      const pageContext = props.pageContextProvider();
      const toolSnapshot = await createToolSnapshot(pageContext);
      const result = await apiClient.heartbeat(session.value.sessionId, {
        clientId,
        pageKey: pageContext.pageKey,
        toolSnapshotVersion: toolSnapshot.version,
      });

      status.value = result.status === "active" ? "connected" : "expired";
      session.value = {
        ...session.value,
        status: result.status === "active" ? "active" : "expired",
        expiresAt: result.expiresAt,
        connectionStatus: status.value,
      };

      if (result.shouldRefreshTools) {
        await refreshTools();
      }
    } catch (error) {
      status.value = "offline";
      errorMessage.value = error instanceof Error ? error.message : String(error);
    }
  }

  function stopHeartbeat() {
    if (heartbeatTimer) {
      globalThis.clearInterval(heartbeatTimer);
      heartbeatTimer = undefined;
    }
  }

  async function createToolSnapshot(pageContext: RemotePageContext) {
    const tools = await props.toolClient.listTools(pageContext.pageKey);

    return {
      pageKey: pageContext.pageKey,
      tools,
      updatedAt: new Date().toISOString(),
      version: `${pageContext.pageKey}-${tools.length}-${Date.now()}`,
    };
  }

  onBeforeUnmount(stopHeartbeat);

  return {
    clientId,
    createSession,
    errorMessage,
    refreshTools,
    session,
    sessionId,
    status,
  };
}

function createClientId() {
  return `remote-client-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}
