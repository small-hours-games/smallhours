// The fast line between a phone controller and the TV, for games whose simulation runs on the TV.
// A WebRTC data channel (unordered, no retransmits) carries the input with the lowest delay, but it
// loses packets on weak Wi-Fi and can look open for many seconds after it died. So a one-off input
// (a swing, a jump) is sent on the channel AND over the WebSocket with the same id: the TV acts on
// the first copy and drops the other. Streams where only the newest value counts (a racket pose)
// use the channel alone.
//
// Phone: const link = SH.phoneLink({ onState(isP2p), onMessage(data) });
//        link.start(); link.input(payload, wsSignal); link.stream(payload); link.signal(sig); link.close();
// TV:    const link = SH.tvLink({ label, onMessage(playerId, data) });
//        link.connect(id); link.send(id, payload); link.signal(id, sig); link.accept(id, iid); link.close();
(function () {
  'use strict';

  var RTC_CONFIG = { iceServers: [{ urls: 'stun:stun.l.google.com:19302' }] };
  // No open channel after this long: ask the TV for a new offer (a reloaded phone never gets one
  // otherwise). Backs off, because on some networks P2P never works and WebSocket carries the game.
  var ASK_DELAYS_MS = [2500, 5000, 10000, 20000, 30000];
  var REMEMBERED_INPUTS = 64;

  function closeQuietly(x) {
    try { if (x) x.close(); } catch { /* already closed */ }
  }

  function addCandidate(pc, candidate) {
    pc.addIceCandidate(new RTCIceCandidate(candidate)).catch(function () {});
  }

  SH.phoneLink = function (opts) {
    var pc = null, dc = null, pid = null, remoteSet = false, pendingIce = [];
    var started = false, askTimer = null, asks = 0, seq = 0;
    var tag = Math.random().toString(36).slice(2, 8);

    function usable() {
      return !!dc && dc.readyState === 'open' && (!pc || (pc.connectionState !== 'disconnected' && pc.connectionState !== 'failed'));
    }

    function askLater() {
      if (askTimer || !started) return;
      askTimer = setTimeout(function () {
        askTimer = null;
        if (!started || usable()) return;
        send({ type: 'RTC_SIGNAL', signal: { rtcHello: true } });
        asks += 1;
        askLater();
      }, ASK_DELAYS_MS[Math.min(asks, ASK_DELAYS_MS.length - 1)]);
    }

    function dropPeer() {
      var oldDc = dc, oldPc = pc;
      dc = null; pc = null; pid = null; remoteSet = false; pendingIce = [];
      if (oldDc) oldDc.onclose = null;
      if (oldPc) oldPc.onconnectionstatechange = null;
      closeQuietly(oldDc);
      closeQuietly(oldPc);
    }

    function openPeer() {
      if (typeof RTCPeerConnection === 'undefined') return;   // WebSocket carries the game
      var me = new RTCPeerConnection(RTC_CONFIG);
      pc = me;
      me.ondatachannel = function (ev) {
        if (pc !== me) return;
        dc = ev.channel;
        dc.onopen = function () {
          asks = 0;
          clearTimeout(askTimer);
          askTimer = null;
          opts.onState(true);
        };
        dc.onclose = function () { opts.onState(false); askLater(); };
        dc.onmessage = function (m) {
          var d;
          try { d = JSON.parse(m.data); } catch { return; }
          opts.onMessage(d);
        };
        if (dc.readyState === 'open') dc.onopen();
      };
      me.onicecandidate = function (e) {
        if (e.candidate && pc === me) send({ type: 'RTC_SIGNAL', signal: { candidate: e.candidate, pid: pid || undefined } });
      };
      me.onconnectionstatechange = function () {
        if (pc !== me) return;
        opts.onState(usable());
        if (me.connectionState === 'failed') askLater();
      };
    }

    function trySend(payload) {
      if (!usable()) return false;
      try { dc.send(JSON.stringify(payload)); return true; } catch { return false; }
    }

    function answer(sig) {
      // A second offer means the TV started over (it reloaded, or we asked): the old peer is dead.
      if (remoteSet || pid) dropPeer();
      if (!pc) openPeer();
      var me = pc;
      if (!me) return;
      pid = sig.pid || null;
      me.setRemoteDescription(new RTCSessionDescription(sig.sdp))
        .then(function () {
          if (pc !== me) return null;
          remoteSet = true;
          pendingIce.splice(0).forEach(function (c) { addCandidate(me, c); });
          return me.createAnswer();
        })
        .then(function (ans) { return ans && me.setLocalDescription(ans); })
        .then(function () {
          if (pc === me && remoteSet) send({ type: 'RTC_SIGNAL', signal: { sdp: me.localDescription, pid: pid || undefined } });
        })
        .catch(function () { if (pc === me) { dropPeer(); askLater(); } });
    }

    return {
      isOpen: usable,
      start: function () {
        if (started) return;
        started = true;
        opts.onState(false);
        openPeer();
        askLater();
      },
      /** A one-off input that must arrive exactly once. wsSignal is its WebSocket form. */
      input: function (payload, wsSignal) {
        var iid = tag + '-' + (++seq);
        trySend(Object.assign({}, payload, { iid: iid }));
        send({ type: 'RTC_SIGNAL', signal: Object.assign({}, wsSignal, { iid: iid }) });
      },
      /** Newest value wins; skipped while the channel is down. */
      stream: trySend,
      signal: function (sig) {
        if (!started) this.start();
        if (sig.sdp) answer(sig);
        else if (sig.candidate && pc) {
          if (sig.pid && pid && sig.pid !== pid) return;
          if (remoteSet) addCandidate(pc, sig.candidate);
          else pendingIce.push(sig.candidate);
        }
      },
      close: function () {
        started = false;
        clearTimeout(askTimer);
        askTimer = null;
        asks = 0;
        dropPeer();
        opts.onState(false);
      },
    };
  };

  SH.tvLink = function (opts) {
    var peers = new Map();   // playerId -> { pc, dc, pid, remoteSet, pendingIce }
    var seen = new Map();    // playerId -> ids of the latest inputs
    var run = Math.random().toString(36).slice(2, 8), count = 0;

    function drop(id) {
      var entry = peers.get(id);
      if (!entry) return;
      peers.delete(id);
      closeQuietly(entry.dc);
      closeQuietly(entry.pc);
    }

    function connect(id) {
      if (peers.has(id) || String(id).indexOf('bot_') === 0 || typeof RTCPeerConnection === 'undefined') return;
      var pc = new RTCPeerConnection(RTC_CONFIG);
      var entry = { pc: pc, dc: null, pid: run + '-' + (++count), remoteSet: false, pendingIce: [] };
      peers.set(id, entry);
      entry.dc = pc.createDataChannel(opts.label, { ordered: false, maxRetransmits: 0 });
      entry.dc.onmessage = function (ev) {
        var d;
        try { d = JSON.parse(ev.data); } catch { return; }
        opts.onMessage(id, d);
      };
      pc.onicecandidate = function (e) {
        if (e.candidate) send({ type: 'RTC_SIGNAL', toPlayerId: id, signal: { candidate: e.candidate, pid: entry.pid } });
      };
      // The phone notices a dead line too and asks for a new offer (rtcHello).
      pc.onconnectionstatechange = function () {
        if ((pc.connectionState === 'failed' || pc.connectionState === 'closed') && peers.get(id) === entry) drop(id);
      };
      pc.createOffer()
        .then(function (offer) { return pc.setLocalDescription(offer); })
        .then(function () { send({ type: 'RTC_SIGNAL', toPlayerId: id, signal: { sdp: pc.localDescription, pid: entry.pid } }); })
        .catch(function () {});
    }

    return {
      connect: connect,
      send: function (id, payload) {
        var entry = peers.get(id);
        if (!entry || !entry.dc || entry.dc.readyState !== 'open') return false;
        try { entry.dc.send(JSON.stringify(payload)); return true; } catch { return false; }
      },
      /** True the first time an input id is seen. Inputs without an id are always taken. */
      accept: function (id, iid) {
        if (!iid) return true;
        var ids = seen.get(id);
        if (!ids) seen.set(id, ids = []);
        if (ids.indexOf(iid) >= 0) return false;
        ids.push(iid);
        if (ids.length > REMEMBERED_INPUTS) ids.shift();
        return true;
      },
      signal: function (id, sig) {
        if (sig.rtcHello) { drop(id); connect(id); return; }
        var entry = peers.get(id);
        if (!entry || (sig.pid && sig.pid !== entry.pid)) return;
        if (sig.sdp) {
          entry.pc.setRemoteDescription(new RTCSessionDescription(sig.sdp))
            .then(function () {
              entry.remoteSet = true;
              entry.pendingIce.splice(0).forEach(function (c) { addCandidate(entry.pc, c); });
            })
            .catch(function () {});
        } else if (sig.candidate) {
          if (entry.remoteSet) addCandidate(entry.pc, sig.candidate);
          else entry.pendingIce.push(sig.candidate);
        }
      },
      close: function () {
        Array.from(peers.keys()).forEach(drop);
        seen.clear();
      },
    };
  };
})();
