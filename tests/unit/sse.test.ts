/**
 * SSE 实时推送单元测试
 */

import {
  broadcastSimulationEvent,
  registerSSEConnection,
} from '../../src/server/routes/sse';

describe('SSE Route', () => {
  describe('registerSSEConnection', () => {
    it('should register a client and return cleanup function', () => {
      const client = jest.fn();
      const cleanup = registerSSEConnection('run-001', client);
      expect(typeof cleanup).toBe('function');
      cleanup();
    });

    it('should call client when broadcastSimulationEvent is called', () => {
      const client = jest.fn();
      registerSSEConnection('run-002', client);
      broadcastSimulationEvent('run-002', 'status_changed', { status: 'completed', progress: 100 });
      expect(client).toHaveBeenCalledWith('status_changed', { status: 'completed', progress: 100 });
    });

    it('should not call client for different run_id', () => {
      const client = jest.fn();
      registerSSEConnection('run-003', client);
      broadcastSimulationEvent('run-004', 'status_changed', { status: 'completed' });
      expect(client).not.toHaveBeenCalled();
    });
  });

  describe('broadcastSimulationEvent', () => {
    it('should broadcast to all registered clients for a run_id', () => {
      const client1 = jest.fn();
      const client2 = jest.fn();
      registerSSEConnection('run-005', client1);
      registerSSEConnection('run-005', client2);
      broadcastSimulationEvent('run-005', 'status_changed', { status: 'running', progress: 50 });
      expect(client1).toHaveBeenCalledWith('status_changed', { status: 'running', progress: 50 });
      expect(client2).toHaveBeenCalledWith('status_changed', { status: 'running', progress: 50 });
    });
  });
});