type AudioWindow = Window & { webkitAudioContext?: typeof AudioContext };

import { reportNonFatal, settleNonFatal } from "@/lib/errors";

let audio: AudioContext | undefined;

// Browsers allow sound only after a user gesture. Reuse the unlocked context
// instead of allocating a suspended context for each incoming event.
function unlockOrderAudio() {
  try {
    const Audio = window.AudioContext ?? (window as AudioWindow).webkitAudioContext;
    if (!Audio) return;
    audio ??= new Audio();
    if (audio.state === "suspended") {
      void audio.resume().catch((error) => reportNonFatal("order alert audio resume", error));
    }
  } catch (error) {
    reportNonFatal("order alert audio unlock", error);
  }
}

export function disposeOrderAlert() {
  if (typeof window !== "undefined") {
    window.removeEventListener("pointerdown", unlockOrderAudio);
    window.removeEventListener("keydown", unlockOrderAudio);
  }
  if (audio) {
    void settleNonFatal(audio.close(), "order alert audio close");
    audio = undefined;
  }
}

if (typeof window !== "undefined") {
  window.addEventListener("pointerdown", unlockOrderAudio, { passive: true });
  window.addEventListener("keydown", unlockOrderAudio);
}
if (import.meta.hot) {
  import.meta.hot.dispose(disposeOrderAlert);
}

export function playOrderAlert() {
  try {
    if (!audio || audio.state !== "running") return;
    const start = audio.currentTime;
    const bus = audio.createGain();
    bus.gain.value = 0.8;
    bus.connect(audio.destination);
    const tones = [740, 988, 740, 988];
    tones.forEach((frequency, index) => {
      const time = start + index * 0.29, stop = time + 0.22;
      const oscillator = audio!.createOscillator();
      const envelope = audio!.createGain();
      oscillator.type = "triangle";
      oscillator.frequency.value = frequency;
      envelope.gain.setValueAtTime(0, time);
      envelope.gain.linearRampToValueAtTime(0.85, time + 0.018);
      envelope.gain.exponentialRampToValueAtTime(0.01, stop);
      oscillator.connect(envelope).connect(bus);
      oscillator.onended = () => {
        oscillator.disconnect();
        envelope.disconnect();
        if (index === tones.length - 1) bus.disconnect();
      };
      oscillator.start(time);
      oscillator.stop(stop);
    });
  } catch (error) {
    reportNonFatal("order alert playback", error);
  }
}
