'use strict';

// Settings > Flow Server > Alexa (5.5.0): the signed-in profile's paired
// Alexas, and Connect Alexa's popup with the code to say ("Alexa, sag Flow
// verbinde 4821"), the Alexas paired with their Disconnect, and the skill's
// setup in short steps with the endpoint (how_to_setup_alexa.md has it all). The server does the rest (its alexa.js); a part of
// SettingsPanel (settingsPanel.js).

extend(SettingsPanel, {
  _alexaRow() {
    const on = () => Store.settings.serverOn && Store.server.state === 'online';
    this._alexaState = h('div.settings__desc.alexa-state');
    const button = h('button.btn.btn--small', { type: 'button', onclick: () => this._openAlexa() }, T('settings.alexa.connect'));
    const row = this._row({
      label: T('settings.alexa.label'),
      desc: T('settings.alexa.desc'),
      sub: true,
      when: () => on() && Store.server.alexa,
      show: () => Store.settings.serverOn,
      right: button,
    });
    row.querySelector('.settings__left').appendChild(this._alexaState);
    this._refresh.push(() => {
      button.disabled = !(on() && Store.server.alexa);
    });
    this._alexaSeen = '';
    this._drawAlexa();
    return row;
  },

  /** The line under the row: how many Alexas are paired, or why there can be none. */
  async _drawAlexa() {
    const node = this._alexaState;
    if (!node) return;
    const s = Store.server;
    if (!Store.settings.serverOn || s.state !== 'online') {
      node.textContent = T('settings.media.needsServer');
      this._alexaSeen = '';
      return;
    }
    if (!s.alexa) {
      node.textContent = T('settings.alexa.state.olderServer');
      return;
    }
    // Asked once per server and profile while Settings is open (and again after the popup).
    const key = `${s.serverId}|${s.profile ? s.profile.id : ''}`;
    if (this._alexaSeen === key) return;
    this._alexaSeen = key;
    try {
      this._showAlexaState(await window.flow.alexa('status'));
    } catch {
      this._alexaSeen = '';
      node.textContent = '';
    }
  },

  _showAlexaState(status) {
    if (!this._alexaState) return;
    const n = status.links.length;
    // Paired: green, like the server's "Connected to ...", so it is not overlooked.
    clear(this._alexaState);
    this._alexaState.appendChild(n ? h('span.alexa-state__on', T('settings.alexa.state.connected', { count: n })) : document.createTextNode(T('settings.alexa.state.none')));
    if (!status.reachable) this._alexaState.appendChild(document.createTextNode(` ${T('settings.alexa.state.unreachable')}`));
  },

  /** Connect Alexa's popup: a code at once, the Alexas paired, the endpoint. */
  async _openAlexa() {
    let status;
    let code;
    try {
      status = await window.flow.alexa('status');
      code = status.code && status.code.expiresIn > 60 ? status.code : await window.flow.alexa('pair');
    } catch (err) {
      toast(err.message, 'error');
      return;
    }
    const profile = (Store.server.profile && Store.server.profile.name) || T('settings.server.profile.pick.shared');
    const codeNode = h('div.alexa__code');
    const phrase = h('p.alexa__phrase');
    const showCode = () => {
      codeNode.textContent = code.code.split('').join(' ');
      phrase.textContent = T('alexa.code.phrase', { code: code.code });
    };
    showCode();
    const newCode = h('button.btn.btn--small', {
      type: 'button',
      onclick: async () => {
        try {
          code = await window.flow.alexa('pair');
          showCode();
        } catch (err) {
          toast(err.message, 'error');
        }
      },
    }, T('alexa.code.new'));
    const list = h('div.alexa__links');
    const drawLinks = (st) => {
      status = st;
      this._showAlexaState(st);
      clear(list);
      if (!st.links.length) {
        list.appendChild(h('p.settings__note', T('alexa.linked.none')));
        return;
      }
      for (const l of st.links) {
        list.appendChild(h('div.alexa__link',
          h('span', T(l.voice ? 'alexa.linked.itemVoice' : 'alexa.linked.item', { date: Util.fmtDate(l.at) })),
          h('button.btn.btn--small', { type: 'button', onclick: () => unlink({ id: l.id }) }, T('alexa.linked.disconnect'))));
      }
      if (st.links.length > 1) {
        list.appendChild(h('div.alexa__bar', h('button.btn.btn--small', { type: 'button', onclick: () => unlink({ all: true }) }, T('alexa.linked.disconnectAll'))));
      }
    };
    const unlink = async (which) => {
      try {
        drawLinks(await window.flow.alexa('unlink', which));
      } catch (err) {
        toast(err.message, 'error');
      }
    };
    drawLinks(status);
    const copy = Store.can('keyboard') && status.endpoint ? h('button.btn.btn--small', {
      type: 'button',
      onclick: () => navigator.clipboard.writeText(status.endpoint).then(() => toast(T('alexa.endpoint.copied'), 'success'), () => toast(T('qrShare.notCopied'), 'error')),
    }, T('alexa.endpoint.copy')) : null;
    const examples = T('alexa.examples').split('\n');
    // How to set up the skill, roughly: the guide has the details. Under step 3
    // the endpoint's form only: the server's real address is never shown (Copy
    // puts it on the clipboard without showing it).
    const steps = T('alexa.setup.steps').split('\n').map((step, i) => h('li', step,
      i === 2 ? h('div.alexa__endpoint', h('code', T('alexa.setup.endpoint')), copy) : null));
    const modal = Modal.open({
      title: T('alexa.title'),
      className: 'modal--small.modal--alexa',
      body: [
        status.reachable ? null : h('p.settings__note.alexa__warn', T('alexa.unreachable')),
        h('p.settings__note', T('alexa.code.say')),
        codeNode,
        phrase,
        h('p.settings__note', T('alexa.code.once', { profile })),
        h('div.alexa__bar', newCode),
        h('h3.alexa__heading', T('alexa.linked.heading')),
        list,
        h('h3.alexa__heading', T('alexa.examples.heading')),
        h('ul.alexa__examples', examples.map((e) => h('li', e))),
        h('h3.alexa__heading', T('alexa.setup.heading')),
        h('p.settings__note', T('alexa.setup.guide')),
        h('ol.alexa__steps', steps),
      ],
      buttons: [{ label: T('common.close'), kind: 'primary' }],
      onClose: () => {
        clearInterval(poll);
        this._alexaSeen = '';
        this._drawAlexa();
      },
    });
    // Paired by voice while the popup is open: shown as it happens.
    const poll = setInterval(async () => {
      if (!modal.el.isConnected) {
        clearInterval(poll);
        return;
      }
      try {
        const st = await window.flow.alexa('status');
        if (st.links.length !== status.links.length) drawLinks(st);
      } catch {
        // Away for a moment: asked again next time.
      }
    }, 3000);
  },
});
