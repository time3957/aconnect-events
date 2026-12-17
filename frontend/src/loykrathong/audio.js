export function createAudio({ AppState, appBase, showToast, on }) {
  // ==================== WEB AUDIO SYNTHESIZER (F01 / 5.9) ====================
  const SoundEngine = {
    ctx: null,
    music: null,
    pending: false,
    toggle() {
      if (AppState.live.audioEnabled) {
        AppState.live.audioEnabled = false;
        this.stop();
        this.syncButtons();
        return;
      }
      if (this.pending) return;
      this.pending = true;
      this.start().then((playing) => {
        if (!this.pending) return;
        this.pending = false;
        AppState.live.audioEnabled = playing;
        this.syncButtons();
        if (playing) showToast('🔔 เปิดเสียงดนตรีบรรยากาศคืนวันเพ็ญ', 'info');
      });
    },
    syncButtons() {
      const label = AppState.live.audioEnabled ? '🔊 เปิดเสียง' : '🔇 ปิดเสียง';
      const liveLabel = AppState.live.audioEnabled ? '🔊 เสียง: เปิด' : '🔇 เสียง: ปิด';
      const btnTop = document.getElementById('btn-toggle-audio');
      const btnLive = document.getElementById('btn-live-audio');
      if (btnTop) {
        const icon = btnTop.querySelector('.header-audio-icon');
        const text = btnTop.querySelector('.header-audio-label');
        if (icon && text) {
          icon.textContent = AppState.live.audioEnabled ? '🔊' : '🔇';
          text.textContent = AppState.live.audioEnabled ? 'เปิดเสียง' : 'ปิดเสียง';
          btnTop.setAttribute('aria-label', AppState.live.audioEnabled ? 'เปิดเสียง' : 'ปิดเสียง');
        } else {
          btnTop.textContent = label;
        }
      }
      if (btnLive) btnLive.textContent = liveLabel;
    },
    start() {
      try {
        const AudioCtx = window.AudioContext || window.webkitAudioContext;
        if (AudioCtx && !this.ctx) this.ctx = new AudioCtx();
        if (this.ctx && this.ctx.state === 'suspended') this.ctx.resume().catch(() => {});
        if (!this.music) {
          this.music = new Audio(`${appBase}/assets/events/loykrathong/audio/loykrathong-bgm.mp3`);
          this.music.loop = true;
          this.music.volume = 0.3;
          this.music.preload = 'none';
          this.music.addEventListener('error', () => this.handlePlaybackFailure());
        }
        return this.music.play().then(() => true, () => {
          this.handlePlaybackFailure();
          return false;
        });
      } catch (_) {
        this.handlePlaybackFailure();
        return Promise.resolve(false);
      }
    },
    playChimeNote(freq, gainLevel = 0.06) {
      if (!this.ctx || !AppState.live.audioEnabled) return;
      try {
        const now = this.ctx.currentTime;
        const osc = this.ctx.createOscillator();
        const gain = this.ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(freq, now);
        gain.gain.setValueAtTime(0.001, now);
        gain.gain.exponentialRampToValueAtTime(gainLevel, now + 0.05);
        gain.gain.exponentialRampToValueAtTime(0.0001, now + 2.1);
        osc.connect(gain);
        gain.connect(this.ctx.destination);
        osc.start(now);
        osc.stop(now + 2.2);
      } catch (_) {}
    },
    stop() {
      if (this.music) this.music.pause();
    },
    handlePlaybackFailure() {
      const shouldNotify = this.pending || AppState.live.audioEnabled;
      this.pending = false;
      AppState.live.audioEnabled = false;
      this.stop();
      this.syncButtons();
      if (shouldNotify) showToast('ไม่สามารถเล่นไฟล์เพลงพื้นหลังได้', 'error');
    },
  };

  on('btn-toggle-audio', 'click', () => SoundEngine.toggle());
  on('btn-live-audio', 'click', () => SoundEngine.toggle());

  return SoundEngine;
}
