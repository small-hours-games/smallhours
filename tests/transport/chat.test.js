import { describe, it, expect, vi } from 'vitest';
import { handleChatMessage } from '../../src/transport/handlers/chat.js';

function sendChat(text) {
  const ctx = {
    send: vi.fn(),
    broadcastToRoom: vi.fn(),
    checkChatRateLimit: () => true,
  };
  const room = { code: 'ABCD', players: new Map([['p1', { username: 'Alice', avatar: '🐸' }]]) };
  handleChatMessage({}, { playerId: 'p1' }, room, { type: 'CHAT_MESSAGE', text }, ctx);
  return ctx.broadcastToRoom;
}

describe('handleChatMessage', () => {
  it('handles a huge message of "<" characters quickly and caps the text', () => {
    const text = '<'.repeat(1_000_000);
    const start = performance.now();
    const broadcast = sendChat(text);
    expect(performance.now() - start).toBeLessThan(1000);
    expect(broadcast).toHaveBeenCalledTimes(1);
    expect(broadcast.mock.calls[0][1].text.length).toBeLessThanOrEqual(200);
  });

  it('strips tags from a normal message', () => {
    const broadcast = sendChat('<b>hi</b>');
    expect(broadcast).toHaveBeenCalledWith('ABCD', expect.objectContaining({
      type: 'CHAT_MESSAGE',
      playerId: 'p1',
      username: 'Alice',
      text: 'hi',
    }));
  });

  it('keeps a "<" that does not start a tag', () => {
    const broadcast = sendChat('<i>1</i> < 2');
    expect(broadcast.mock.calls[0][1].text).toBe('1 < 2');
  });
});
