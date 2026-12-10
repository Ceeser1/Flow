'use strict';

// The Queue drawer (the Queue button next to "from [playlist]"): it slides in
// from the right with the song playing, the songs added by hand ("Add to
// Queue") and the next ones from the list playing (queue.js). A click on an
// entry plays it now, its x takes it out, and a song can be dragged up or
// down to another place in its own part (the grab handle shows in front of
// the song under the pointer; on the phone a finger takes it by the handle,
// or held still on it). It follows the player while it is open.

const QueueView = {
  modal: null,
  listEl: null,
  drag: null,          // the drag in progress
  _pending: false,     // a redraw asked for during a drag
  _justDragged: false, // swallows the click that ends a drag

  open() {
    if (this.modal) return;
    this.listEl = h('div.queue');
    const redraw = () => this.draw();
    this.modal = Modal.open({
      title: T('common.queue'),
      className: 'modal--queue',
      drawer: true,
      body: [this.listEl],
      onClose: () => {
        Player._listeners = Player._listeners.filter((fn) => fn !== redraw);
        Store._listeners = Store._listeners.filter((fn) => fn !== redraw);
        Session._listeners = Session._listeners.filter((fn) => fn !== redraw);
        this.modal = null;
        this.listEl = null;
        this.drag = null;
      },
    });
    Player.onChange(redraw);
    Store.onLibrary(redraw);
    // A session's host changing what its members may do with the queue.
    Session.onChange(redraw);
    // On the phone it goes away swiped to either side, unless a song is held.
    if (Mobile.on) Mobile.swipeToClose(this.modal, ['left', 'right'], () => !!(this.drag || this._held));
    this.draw();
  },

  draw() {
    const box = this.listEl;
    if (!box) return;
    // Not under a song being dragged: once it is dropped.
    if (this.drag) {
      this._pending = true;
      return;
    }
    // Topped up first, so the list is the one Next will follow.
    // (In another device's session the host's queue is shown as it is.)
    if (Player.contextId && !Player.remote) Player.queue.fill(Player.idsOf(Player.contextId));
    const q = Player.queue;
    // In a session whose members only add to the queue (5.3), it is to look at:
    // no x, no Clear, nothing to drag or to click on.
    const locked = this._locked();
    const lk = locked ? ':locked' : '';
    box.classList.toggle('queue--locked', locked);

    // Drawn in place (4.6; it was emptied and filled at every change of the
    // player or the library): each part keeps its node while it is the same
    // (a song's row: the same song, unchanged, at the same place), so only
    // what differs is put into the page.
    const kept = box._parts || new Map();
    const parts = new Map();
    const nodes = [];
    const put = (key, song, make) => {
      const old = kept.get(key);
      let node = old && old.song === song ? old.node : null;
      if (node) {
        // Left as a drag ended on it.
        node.style.transform = '';
        node.classList.remove('queue__row--dragging', 'queue__row--held');
      } else {
        node = make();
      }
      parts.set(key, { node, song });
      nodes.push(node);
    };

    const current = Player.currentId ? Store.song(Player.currentId) : null;
    put('head:now', null, () => h('div.queue__head', T('common.nowPlaying')));
    if (current) put(`now:${current.id}:${Player.isPlaying ? 1 : 0}`, current, () => this._row(current, { now: true }));
    else put('empty:now', null, () => h('div.queue__empty', T('common.nothingIsPlaying')));

    const manual = q.manual.map((id) => Store.song(id));
    if (manual.some(Boolean)) {
      put(`head:manual${lk}`, null, () => h('div.queue__head',
        h('span', T('queue.nextInQueue')),
        locked ? null : h('button.link-btn.queue__clear', { type: 'button', onclick: () => Player.clearQueue() }, T('common.clear'))));
      manual.forEach((song, i) => {
        if (song) put(`manual:${i}:${song.id}${lk}`, song, () => this._row(song, { part: 'manual', index: i, locked }));
      });
    }

    const listName = Player.listName();
    const auto = q.auto.map((id) => Store.song(id));
    if (listName && auto.some(Boolean)) {
      // The list's songs, then those "Continue with similar songs" added.
      const similar = (i) => q.dj && q.dj.has(q.auto[i]);
      if (!similar(0)) {
        put(`head:auto:${q.shuffle ? 1 : 0}:${listName}`, null, () => h('div.queue__head',
          h('span', T('queue.nextFrom', { list: listName })),
          q.shuffle ? h('span.queue__note', T('queue.shuffled')) : null));
      }
      let headed = false;
      auto.forEach((song, i) => {
        if (similar(i) && !headed) {
          headed = true;
          put('head:similar', null, () => h('div.queue__head', h('span', T('queue.thenSimilar'))));
        }
        if (song) put(`auto:${i}:${song.id}${lk}`, song, () => this._row(song, { part: 'auto', index: i, locked }));
      });
    } else if (!manual.some(Boolean)) {
      put('empty', null, () => h('div.queue__empty', T('queue.empty')));
    }
    box._parts = parts;
    setChildren(box, nodes, { alike: false, gone: (node) => releaseCovers([node]) });
  },

  /** The host of the session this app is in keeps the queue to itself (its members only add to it). */
  _locked() {
    return !Session.allows('queueMove');
  },

  _row(song, { now = false, part = null, index = 0, locked = false }) {
    const text = h('span.queue__text',
      h('span.queue__title', song.title + (song.mix ? ` (${song.mix})` : '')),
      h('span.queue__artist', song.artist || ''));
    if (now) {
      return h('div.queue__row.queue__row--now',
        h('span.queue__grab'),
        h('span.queue__icon', { html: Player.isPlaying ? Icons.pulse : Icons.pause }),
        Covers.el(song),
        text,
        h('span.queue__dur', Util.fmtClock(song.duration)));
    }
    const row = h('div.queue__row', {
      title: locked ? '' : T('queue.song.play.tooltip', { song: song.title }),
      dataset: { part, index: String(index) },
      onclick: (e) => {
        if (this._justDragged || e.target.closest('button') || this._locked()) return;
        Player.playFromQueue(part, index);
      },
    },
    h('span.queue__grab', h('img', { src: '../images/grab.png', alt: '' })),
    h('span.queue__num', String(index + 1)),
    Covers.el(song),
    text,
    h('span.queue__dur', Util.fmtClock(song.duration)),
    locked ? null : iconButton('act.act--red.queue__remove', Icons.x, T('queue.song.remove'), () => Player.removeFromQueue(part, index)));
    row.addEventListener('pointerdown', (e) => this._press(e, row));
    // The phone's own menu on a long press.
    row.addEventListener('contextmenu', (e) => {
      if (Mobile.on) e.preventDefault();
    });
    return row;
  },

  // ---- dragging ----
  //
  // The song follows the pointer; the others of its part slide out of the way
  // to show where it will land. Positions are taken once at the start, in the
  // list's own coordinates, so scrolling while dragging (near the top or
  // bottom edge) keeps them right.

  _press(e, row) {
    if (e.button !== 0 || e.target.closest('button') || this._locked()) return;
    // A finger moving straight away scrolls the list: it takes a song by its
    // handle, or held still for a moment.
    if (e.pointerType === 'touch' && !e.target.closest('.queue__grab')) this._hold(e, row);
    else this._drag(e, row);
  },

  HOLD_MS: 350,

  /**
   * A finger held still on a song picks it up (a buzz says so); moved before
   * that, it scrolls. Once held, the list does not scroll under it.
   */
  _hold(e, row) {
    const start = { x: e.clientX, y: e.clientY };
    const stopScroll = (ev) => {
      if (ev.cancelable) ev.preventDefault();
    };
    const off = () => {
      clearTimeout(timer);
      row.removeEventListener('pointermove', moved);
      row.removeEventListener('pointerup', off);
      row.removeEventListener('pointercancel', off);
    };
    const moved = (ev) => {
      if (Math.hypot(ev.clientX - start.x, ev.clientY - start.y) > 10) off();
    };
    const timer = setTimeout(() => {
      off();
      this._held = true;
      if (navigator.vibrate) navigator.vibrate(15);
      row.classList.add('queue__row--held');
      row.addEventListener('touchmove', stopScroll, { passive: false });
      const letGo = () => {
        this._held = false;
        row.classList.remove('queue__row--held');
        row.removeEventListener('touchmove', stopScroll);
        row.removeEventListener('pointerup', letGo);
        row.removeEventListener('pointercancel', letGo);
        // Held and let go without moving: not a tap that plays the song.
        this._justDragged = true;
        setTimeout(() => {
          this._justDragged = false;
        }, 400);
      };
      row.addEventListener('pointerup', letGo);
      row.addEventListener('pointercancel', letGo);
      this._drag(e, row);
    }, this.HOLD_MS);
    row.addEventListener('pointermove', moved);
    row.addEventListener('pointerup', off);
    row.addEventListener('pointercancel', off);
  },

  _drag(e, row) {
    const body = row.closest('.modal__body');
    const part = row.dataset.part;
    const rows = [...this.listEl.querySelectorAll(`.queue__row[data-part="${part}"]`)];
    const from = rows.indexOf(row);
    const start = { y: e.clientY, scroll: body.scrollTop };
    // Captured at once, so a quick flick still reaches the row.
    row.setPointerCapture(e.pointerId);
    let active = false;
    let target = from;
    // The part's songs as they are now: the queue may move on while one is held.
    const listOf = () => (part === 'manual' ? Player.queue.manual : Player.queue.auto);
    const was = listOf().slice();

    const offsetOf = (dy) => dy + body.scrollTop - start.scroll;
    const tops = rows.map((r) => r.offsetTop);
    const step = rows.length > 1 ? tops[1] - tops[0] : row.offsetHeight;

    const move = (ev) => {
      let dy = offsetOf(ev.clientY - start.y);
      if (!active) {
        if (Math.abs(dy) < 4) return;
        active = true;
        this.drag = { part };
        row.classList.add('queue__row--dragging');
        this.listEl.classList.add('queue--dragging');
      }
      // Near an edge: scroll that way.
      const r = body.getBoundingClientRect();
      if (ev.clientY < r.top + 40) body.scrollTop -= 10;
      else if (ev.clientY > r.bottom - 40) body.scrollTop += 10;
      dy = offsetOf(ev.clientY - start.y);
      // No further than the first and last song of its part.
      dy = Math.max(tops[0] - tops[from], Math.min(tops[rows.length - 1] - tops[from], dy));
      row.style.transform = `translateY(${dy}px)`;
      // Past a song once its middle is reached, the held song's middle
      // counting: held against the last (or first) song, that one is passed.
      const centre = tops[from] + dy + row.offsetHeight / 2;
      target = from;
      rows.forEach((other, i) => {
        const mid = tops[i] + other.offsetHeight / 2;
        if (i > from && centre >= mid) target += 1;
        if (i < from && centre <= mid) target -= 1;
      });
      rows.forEach((other, i) => {
        if (i === from) return;
        let shift = 0;
        if (from < target && i > from && i <= target) shift = -step;
        if (target < from && i >= target && i < from) shift = step;
        other.style.transform = shift ? `translateY(${shift}px)` : '';
      });
    };

    const up = () => {
      row.removeEventListener('pointermove', move);
      row.removeEventListener('pointerup', up);
      row.removeEventListener('pointercancel', up);
      if (!active) return;
      this.drag = null;
      this._justDragged = true;
      setTimeout(() => {
        this._justDragged = false;
      }, 0);
      this.listEl.classList.remove('queue--dragging');
      if (target !== from) {
        // Songs that began to play meanwhile left the top of the part (the
        // rows shown are the old ones): the same two songs, where they are
        // now. Changed in any other way, nothing is moved.
        const now = listOf();
        const gone = [0, 1, 2, 3].find((n) => was.length - n <= now.length && was.slice(n).every((id, i) => now[i] === id));
        const a = Number(rows[from].dataset.index) - gone;
        const b = Number(rows[target].dataset.index) - gone;
        if (gone !== undefined && a >= 0 && b >= 0) Player.moveInQueue(part, a, b);
        else this._pending = true;
      } else {
        this._pending = true;
      }
      if (this._pending) {
        this._pending = false;
        this.draw();
      }
    };

    row.addEventListener('pointermove', move);
    row.addEventListener('pointerup', up);
    row.addEventListener('pointercancel', up);
  },
};
