import { useEffect, useCallback } from 'react';
import { wsService } from '../services/websocket';

export function useWebSocket(projectId: string | undefined) {
  useEffect(() => {
    if (projectId) {
      wsService.subscribe(projectId);
      return () => {
        wsService.unsubscribe(projectId);
      };
    }
  }, [projectId]);

  const on = useCallback((type: string, handler: (data: unknown) => void) => {
    return wsService.on(type, handler);
  }, []);

  return { on };
}

export function useWebSocketEvent<T = unknown>(
  type: string,
  handler: (data: T) => void,
  deps: React.DependencyList = []
) {
  useEffect(() => {
    return wsService.on(type, handler as (data: unknown) => void);
  }, [type, ...deps]);
}
