// Playing by moving the phone: roll it to steer, tip or lift it to jump, dip it to duck.
import { clamp } from './core.js';
const D = Math.PI / 180, now = () => performance.now(), wait = (p, ms) => Promise.race([p, new Promise(r => setTimeout(r, ms))]);
// window.orientation first: iPhones and Android agree on it, but iPhones count screen.orientation.angle the other way round
const angle = () => ((window.orientation ?? screen.orientation?.angle ?? 0) + 360) % 360;
const DM = globalThis.DeviceMotionEvent, DO = globalThis.DeviceOrientationEvent;

// some phones claim to have a mouse, so count touch points as well
export const isPhone = () => navigator.maxTouchPoints > 0 || matchMedia('(any-pointer: coarse)').matches;

export class Tilt {
  constructor(on) { // on: {jump()}
    this.on = on; this.live = false; this.x = 0; this.duck = false; this.press = 0; this.up = null; this.can = !!DO && isPhone(); this.said = '-'; this.hO = e => this.orient(e); this.hM = e => this.motion(e); this.centre();
    // inside claude.ai the page has to be allowed to read motion before the browser is asked
    if (this.can) try { globalThis.claude?.use?.('permissions')?.then(async p => { this.perm = p; this.pst = await p?.state?.('motion'); this.on.state?.(this.pst); }).catch(() => {}); } catch (e) {}
    addEventListener('orientationchange', () => this.centre());
  }
  centre() { this.r0 = this.p0 = null; this.armed = true; this.duck = false; this.flick = 0; this.mute = 0; this.last = 0; this.rate = 0; this.x = 0; }
  // Call from a tap. Resolves 'on', 'denied' or 'none' (this browser or app does not pass motion to the page).
  async enable() {
    if (this.live) return 'on'; if (!this.can) return 'none';
    if (this.perm && this.pst !== 'granted') { if (this.pst === 'unavailable') return 'none'; try { await wait(this.perm.request(['motion']), 120000); this.pst = await this.perm.state('motion'); } catch (e) {} }
    const ask = [DM, DO].filter(E => E?.requestPermission).map(E => E.requestPermission()); let no = 'none'; this.said = '-'; if (ask.length) { const r = await Promise.allSettled(ask); this.said = r.map(q => q.value || q.reason?.name || 'error').join('/'); if (r.some(q => q.value === 'denied')) no = 'denied'; } // listen whatever the answer: real events are the only proof
    this.n = 0; this.centre(); addEventListener('deviceorientation', this.hO); addEventListener('devicemotion', this.hM); for (let i = 0; i < 50 && !this.n; i++) await new Promise(r => setTimeout(r, 50));
    if (!this.n) { this.disable(); return no; } this.live = true; return 'on';
  }
  disable() { removeEventListener('deviceorientation', this.hO); removeEventListener('devicemotion', this.hM); this.live = false; this.centre(); }
  jump() { const t = now(); if (t < (this.jt || 0)) return; this.jt = t + 600; this.on.jump(); }
  orient(e) {
    if (e.beta == null || e.gamma == null) return; this.n++; const b = e.beta * D, g = e.gamma * D, a = angle() * D, c = Math.cos(a), s = Math.sin(a);
    // which way is up, seen from the phone, then seen from the screen (portrait or landscape)
    const u = this.up = [-Math.cos(b) * Math.sin(g), Math.sin(b), Math.cos(b) * Math.cos(g)], sx = u[0] * c - u[1] * s, sy = u[0] * s + u[1] * c, roll = Math.asin(clamp(-sx, -1, 1)) / D, pitch = Math.atan2(sy, u[2]) / D;
    const t = now(), dt = clamp((t - this.last) / 1000, .004, .1); this.last = t; if (this.r0 === null) { this.r0 = clamp(roll, -10, 10); this.p0 = pitch; this.dp = 0; }
    const r = roll - this.r0, m = clamp((Math.abs(r) - 1.5) / 16); this.x = Math.sign(r) * Math.pow(m, 1.15);
    let dp = pitch - this.p0; if (dp > 180) dp -= 360; if (dp < -180) dp += 360; this.rate += ((dp - this.dp) / dt - this.rate) * .5; this.dp = dp;
    if (this.armed && dp > 12 && this.rate > 55) { this.armed = false; this.jump(); } else if (dp < 6) this.armed = true;
    if (!this.dip && dp < -11 && this.rate < -45) { this.dip = true; this.press = 1; } else if (this.dip && dp > -6) this.dip = false;
    this.duck = !!this.dip || t < this.flick; const k = dt / (this.dip ? 4 : Math.abs(dp) < 8 ? 5 : 1.6); this.p0 += dp * k; this.dp -= dp * k; // the resting angle follows slow changes of grip
  }
  motion(e) { // a quick lift or drop of the whole phone; measured against gravity, so it does not matter which sign the browser uses
    const a = e.accelerationIncludingGravity, u = this.up; if (!a || a.x == null || !u) return; const d = a.x * u[0] + a.y * u[1] + a.z * u[2]; this.gl = this.gl == null ? d : this.gl + (d - this.gl) * .03; const v = d * (this.gl < 0 ? -1 : 1) - 9.81, t = now(); if (t < this.mute) return;
    if (v > 8) { this.mute = t + 750; this.jump(); } else if (v < -8) { this.mute = t + 1100; this.flick = t + 800; this.press = 1; }
  }
}
