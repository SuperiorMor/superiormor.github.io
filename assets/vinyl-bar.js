/**
 * Shared Bottom Vinyl Turntable Bar
 * Each page/section passes its own `tracks` playlist and `sectionTag`.
 * Never auto-switches tracks on scroll; only user clicks change or play tracks.
 */
(() => {
  window.createVinylBar = function createVinylBar(config) {
    const tracks = Array.isArray(config?.tracks) ? config.tracks : [];
    if (!tracks.length) return { reveal() {}, onScrollUpdate() {} };

    const sectionTag = config.sectionTag || "Фон";
    const autoRevealOnScroll = Boolean(config.autoRevealOnScroll);
    const trackMap = new Map(tracks.map((t) => [t.id, t]));

    const bar = document.createElement("aside");
    bar.className = "vinyl-bar";
    bar.id = "vinylBar";
    bar.setAttribute("aria-label", "Виниловый проигрыватель");
    bar.setAttribute("aria-hidden", "true");

    const deckSide = document.createElement("div");
    deckSide.className = "vinyl-bar__deck-side";

    // Turntable button
    const turntableBtn = document.createElement("button");
    turntableBtn.type = "button";
    turntableBtn.className = "turntable";
    turntableBtn.setAttribute("aria-label", "Запустить или остановить пластинку");

    const vinylDisc = document.createElement("div");
    vinylDisc.className = "vinyl-disc";

    const discLabel = document.createElement("div");
    discLabel.className = "vinyl-disc__label";
    const spindle = document.createElement("span");
    spindle.className = "vinyl-disc__spindle";
    discLabel.appendChild(spindle);
    vinylDisc.appendChild(discLabel);

    turntableBtn.appendChild(vinylDisc);
    turntableBtn.insertAdjacentHTML(
      "beforeend",
      `<svg class="tonearm" viewBox="0 0 24 44" aria-hidden="true">
        <circle cx="18" cy="8" r="4" fill="#c8934a" />
        <circle cx="18" cy="8" r="1.5" fill="#1b252a" />
        <path d="M18 11 L15.5 31 L10 38" fill="none" stroke="#e5d3b4" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" />
        <rect x="7.5" y="36.5" width="4.5" height="5.5" rx="1" transform="rotate(28 9.7 39)" fill="#c8934a" />
      </svg>
      <span class="turntable__led" aria-hidden="true"></span>`
    );

    // Covers container
    const coversWrap = document.createElement("div");
    coversWrap.className = "vinyl-covers";
    coversWrap.setAttribute("role", "group");
    coversWrap.setAttribute("aria-label", "Обложки пластинок");

    const coverButtons = [];
    tracks.forEach((track, idx) => {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "record-cover" + (idx === 0 ? " is-active" : "");
      btn.dataset.record = track.id;
      btn.setAttribute("aria-label", `Пластинка ${idx + 1} — ${track.title}`);

      const discPeek = document.createElement("span");
      discPeek.className = "record-cover__disc";
      discPeek.setAttribute("aria-hidden", "true");

      const art = document.createElement("span");
      art.className = "record-cover__art";

      if (track.coverSrc) {
        const img = document.createElement("img");
        img.src = track.coverSrc;
        img.alt = `Обложка: ${track.title}`;
        if (track.coverPosition) img.style.objectPosition = track.coverPosition;
        art.appendChild(img);
      } else {
        const ph = document.createElement("span");
        ph.className = "record-cover__placeholder";
        ph.textContent = track.badge || `№${idx + 1}`;
        art.appendChild(ph);
      }

      btn.appendChild(discPeek);
      btn.appendChild(art);
      coversWrap.appendChild(btn);
      coverButtons.push(btn);
    });

    // Metadata beside covers
    const meta = document.createElement("div");
    meta.className = "vinyl-bar__meta";
    const zoneTagEl = document.createElement("span");
    zoneTagEl.className = "vinyl-bar__tag";
    zoneTagEl.textContent = sectionTag;
    const trackTitleEl = document.createElement("span");
    trackTitleEl.className = "vinyl-bar__title";
    meta.appendChild(zoneTagEl);
    meta.appendChild(trackTitleEl);

    deckSide.appendChild(turntableBtn);
    deckSide.appendChild(coversWrap);
    deckSide.appendChild(meta);

    // Sound / Pause button on the right
    const soundBtn = document.createElement("button");
    soundBtn.type = "button";
    soundBtn.className = "vinyl-sound-btn";
    soundBtn.setAttribute("aria-label", "Включить звук");
    soundBtn.innerHTML = `<svg class="vinyl-sound-btn__icon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
        <polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"></polygon>
        <path d="M15.54 8.46a5 5 0 0 1 0 7.07"></path>
        <path d="M19.07 4.93a10 10 0 0 1 0 14.14"></path>
      </svg>
      <span class="vinyl-sound-btn__bars" aria-hidden="true"><span></span><span></span><span></span></span>
      <span class="vinyl-sound-btn__label">Звук</span>`;
    const btnLabelEl = soundBtn.querySelector(".vinyl-sound-btn__label");

    bar.appendChild(deckSide);
    bar.appendChild(soundBtn);
    document.body.appendChild(bar);

    const htmlAudio = new Audio();
    htmlAudio.loop = true;
    htmlAudio.preload = "none";
    htmlAudio.volume = 0.58;

    let activeId = tracks[0].id;
    let isPlaying = false;
    let barRevealed = false;
    let swapTimer = null;

    // Web Audio procedural vinyl fallback for demo slots (no audioSrc yet)
    let ac = null;
    let masterGain = null;
    let crackleSrc = null;
    let chordTimer = null;
    let chordStep = 0;

    function ensureAudioContext() {
      if (ac) return;
      const Ctx = window.AudioContext || window.webkitAudioContext;
      if (!Ctx) return;
      ac = new Ctx();
      masterGain = ac.createGain();
      masterGain.gain.setValueAtTime(0.0001, ac.currentTime);
      masterGain.connect(ac.destination);
    }

    function stopProcedural() {
      if (chordTimer) {
        window.clearInterval(chordTimer);
        chordTimer = null;
      }
      if (crackleSrc) {
        try {
          crackleSrc.stop();
        } catch (_e) {}
        crackleSrc = null;
      }
    }

    function playChord(freqs) {
      if (!ac || !masterGain || !isPlaying || !freqs) return;
      const now = ac.currentTime;
      const lp = ac.createBiquadFilter();
      lp.type = "lowpass";
      lp.frequency.setValueAtTime(520, now);

      const chordGain = ac.createGain();
      chordGain.gain.setValueAtTime(0.0001, now);
      chordGain.gain.linearRampToValueAtTime(0.08, now + 0.85);
      chordGain.gain.exponentialRampToValueAtTime(0.001, now + 4.3);

      lp.connect(chordGain);
      chordGain.connect(masterGain);

      freqs.forEach((f, idx) => {
        const osc = ac.createOscillator();
        osc.type = idx % 2 === 0 ? "triangle" : "sine";
        osc.frequency.setValueAtTime(f * (1 + (Math.random() - 0.5) * 0.004), now);
        osc.connect(lp);
        osc.start(now);
        osc.stop(now + 4.4);
      });
    }

    function startProcedural(track) {
      ensureAudioContext();
      if (!ac || !masterGain) return;
      if (ac.state === "suspended") ac.resume();
      stopProcedural();

      const len = ac.sampleRate * 2;
      const buf = ac.createBuffer(1, len, ac.sampleRate);
      const ch = buf.getChannelData(0);
      for (let i = 0; i < len; i++) {
        const r = Math.random();
        ch[i] = r > 0.9965 ? (Math.random() * 2 - 1) * 0.28 : (Math.random() * 2 - 1) * 0.012;
      }
      const bp = ac.createBiquadFilter();
      bp.type = "bandpass";
      bp.frequency.value = 1500;
      bp.Q.value = 0.8;

      const cGain = ac.createGain();
      cGain.gain.value = 0.065;

      crackleSrc = ac.createBufferSource();
      crackleSrc.buffer = buf;
      crackleSrc.loop = true;
      crackleSrc.connect(bp);
      bp.connect(cGain);
      cGain.connect(masterGain);
      crackleSrc.start();

      const chords = track.chords || [[174.61, 220.0, 261.63, 329.63]];
      chordStep = 0;
      playChord(chords[0]);
      chordTimer = window.setInterval(() => {
        if (!isPlaying) return;
        chordStep = (chordStep + 1) % chords.length;
        playChord(chords[chordStep]);
      }, 3800);

      masterGain.gain.cancelScheduledValues(ac.currentTime);
      masterGain.gain.setTargetAtTime(0.85, ac.currentTime, 0.25);
    }

    function updateUIState() {
      const track = trackMap.get(activeId) || tracks[0];
      vinylDisc.style.setProperty("--vinyl-label", track.labelColor || "#e5d3b4");
      trackTitleEl.textContent = track.title;
      zoneTagEl.textContent = track.tag || sectionTag;
      coverButtons.forEach((btn) => {
        btn.classList.toggle("is-active", btn.dataset.record === activeId);
      });
    }

    function startPlayback() {
      const track = trackMap.get(activeId) || tracks[0];
      isPlaying = true;
      bar.classList.add("is-playing");
      soundBtn.setAttribute("aria-label", "Выключить звук");
      btnLabelEl.textContent = "Пауза";

      if (track.audioSrc) {
        stopProcedural();
        const resolvedSrc = new URL(track.audioSrc, window.location.href).href;
        if (htmlAudio.src !== resolvedSrc) {
          htmlAudio.src = resolvedSrc;
        }
        htmlAudio.play().catch(() => {});
      } else {
        htmlAudio.pause();
        startProcedural(track);
      }
    }

    function stopPlayback() {
      isPlaying = false;
      bar.classList.remove("is-playing");
      soundBtn.setAttribute("aria-label", "Включить звук");
      btnLabelEl.textContent = "Звук";
      htmlAudio.pause();
      if (ac && masterGain) {
        masterGain.gain.cancelScheduledValues(ac.currentTime);
        masterGain.gain.setTargetAtTime(0.0001, ac.currentTime, 0.14);
      }
      window.setTimeout(() => {
        if (!isPlaying) stopProcedural();
      }, 260);
    }

    function selectRecord(id, animateSwap) {
      if (!trackMap.has(id) || id === activeId) {
        updateUIState();
        return;
      }
      activeId = id;
      if (animateSwap) {
        turntableBtn.classList.add("is-swapping");
        window.clearTimeout(swapTimer);
        swapTimer = window.setTimeout(() => {
          turntableBtn.classList.remove("is-swapping");
          updateUIState();
        }, 200);
      } else {
        updateUIState();
      }
      if (isPlaying) startPlayback();
    }

    function reveal() {
      if (barRevealed) return;
      barRevealed = true;
      bar.classList.add("is-visible");
      bar.setAttribute("aria-hidden", "false");
    }

    function onScrollUpdate(y) {
      if (autoRevealOnScroll && y > 2) {
        reveal();
      }
    }

    function togglePlay() {
      if (isPlaying) {
        stopPlayback();
      } else {
        startPlayback();
      }
    }

    turntableBtn.addEventListener("click", togglePlay);
    soundBtn.addEventListener("click", togglePlay);
    coverButtons.forEach((btn) => {
      btn.addEventListener("click", () => {
        const id = btn.dataset.record;
        if (id === activeId && isPlaying) {
          stopPlayback();
          return;
        }
        selectRecord(id, true);
        if (!isPlaying) startPlayback();
      });
    });

    window.addEventListener("pagehide", stopPlayback);

    updateUIState();
    if (!autoRevealOnScroll) {
      window.requestAnimationFrame(() => window.requestAnimationFrame(reveal));
    }

    return { reveal, onScrollUpdate };
  };
})();
