import { useEffect, useRef, useCallback, useState } from 'react';

export interface SSEProgress {
  run_id: string;
  status: 'pending' | 'running' | 'completed' | 'failed';
  progress: number;
  intercepted_count?: number;
  warned_count?: number;
  passed_count?: number;
}

interface UseSimulationSSEOptions {
  runId: string | null;
  onStatusChanged?: (data: SSEProgress) => void;
  onProgress?: (data: SSEProgress) => void;
  maxRetries?: number;
}

export function useSimulationSSE({ runId, onStatusChanged, onProgress, maxRetries = 3 }: UseSimulationSSEOptions) {
  const [connected, setConnected] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const eventSourceRef = useRef<EventSource | null>(null);
  const retryCountRef = useRef(0);
  const retryTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const connect = useCallback(() => {
    if (!runId) return;

    // Clean up any existing connection
    if (eventSourceRef.current) {
      eventSourceRef.current.close();
    }

    const apiBase = import.meta.env.VITE_API_BASE_URL || 'http://localhost:3001/api/v1';
    const url = `${apiBase}/simulations/${runId}/stream`;

    try {
      const eventSource = new EventSource(url);
      eventSourceRef.current = eventSource;

      eventSource.onopen = () => {
        setConnected(true);
        setError(null);
        retryCountRef.current = 0;
      };

      eventSource.onmessage = (event) => {
        try {
          const data: SSEProgress = JSON.parse(event.data);
          if (data.status) {
            onStatusChanged?.(data);
          }
          if (data.progress !== undefined) {
            onProgress?.(data);
          }
        } catch {
          // Ignore parse errors
        }
      };

      eventSource.onerror = () => {
        setConnected(false);
        eventSource.close();

        if (retryCountRef.current < maxRetries) {
          const delay = Math.min(1000 * Math.pow(2, retryCountRef.current), 10000);
          retryCountRef.current++;
          retryTimeoutRef.current = setTimeout(() => {
            connect();
          }, delay);
        } else {
          setError('SSE 连接失败，已达到最大重试次数');
        }
      };
    } catch (e) {
      setError(`SSE 连接异常: ${e}`);
    }
  }, [runId, maxRetries, onStatusChanged, onProgress]);

  const disconnect = useCallback(() => {
    if (eventSourceRef.current) {
      eventSourceRef.current.close();
      eventSourceRef.current = null;
    }
    if (retryTimeoutRef.current) {
      clearTimeout(retryTimeoutRef.current);
      retryTimeoutRef.current = null;
    }
    setConnected(false);
    retryCountRef.current = 0;
  }, []);

  useEffect(() => {
    if (runId) {
      connect();
    }
    return () => {
      disconnect();
    };
  }, [runId, connect, disconnect]);

  return { connected, error, disconnect, reconnect: connect };
}