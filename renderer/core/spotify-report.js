'use strict';

/**
 * Plain-text report for the Spotify feasibility test (Phase 1).
 *
 * Pure browser helper loaded before spotify.js (window.CMSpotifyReport) and
 * tested in test/spotify-report.test.js. Every value goes through
 * sanitizeReportText: tokens, client IDs, e-mails, usernames, account IDs or
 * device names must never end up in the report the tester sends back.
 */
(function () {
  function sanitizeReportText(value, max) {
    const limit = Math.max(20, Math.min(1000, Number(max) || 240));
    let text = String(value == null ? '' : value)
      .replace(/[\u0000-\u001f\u007f]+/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
    text = text
      .replace(/\bBearer\s+[A-Za-z0-9._~+/=-]+/gi, 'Bearer [entfernt]')
      .replace(/(^|[\s?&])((?:access_token|refresh_token|token|code|client_id|state)=)[^&\s]+/gi, '$1$2[entfernt]')
      .replace(/"(?:access_token|refresh_token|token|client_id|clientId)"\s*:\s*"[^"]*"/gi, '"[entfernt]"')
      .replace(/\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b/g, '[entfernt]')
      .replace(/\b(?:user|username|account|account_id|device|device_id|device_name|email)\s*[=:]\s*\S+/gi, '[entfernt]')
      .replace(/\bdevice\s+[A-Za-z0-9._-]{4,}\b/gi, 'device [entfernt]')
      .replace(/\b(?:BQ|AQA)[A-Za-z0-9_-]{8,}\b/g, '[entfernt]')
      .replace(/\b[A-Fa-f0-9]{16,}\b/g, '[entfernt]')
      .replace(/\b(?=[A-Za-z0-9_-]*[A-Za-z])(?=[A-Za-z0-9_-]*[0-9])[A-Za-z0-9_-]{16,}\b/g, '[entfernt]');
    if (text.length > limit) text = `${text.slice(0, limit - 1)}…`;
    return text;
  }

  function eventTime(value) {
    const date = new Date(value);
    return Number.isFinite(date.getTime()) ? date.toISOString() : sanitizeReportText(value, 40);
  }

  function buildReport(input) {
    const data = input && typeof input === 'object' ? input : {};
    const widevine = data.widevine && typeof data.widevine === 'object' ? data.widevine : {};
    const events = Array.isArray(data.events) ? data.events : [];
    const connect = data.connect && typeof data.connect === 'object' ? data.connect : {};
    const testPlay = data.testPlay && typeof data.testPlay === 'object' ? data.testPlay : {};
    const lines = [];
    lines.push('CleanMusic – Spotify-Testbericht');
    lines.push(`App-Version: ${sanitizeReportText(data.appVersion || 'unbekannt', 40)}`);
    lines.push(
      widevine.found
        ? `Widevine-CDM: gefunden (Version ${sanitizeReportText(widevine.version || 'unbekannt', 40)})`
        : 'Widevine-CDM: nicht gefunden'
    );

    if (connect.status === 'ok') {
      lines.push(`connect(): Erfolg (${connect.value === false ? 'false' : 'true'})`);
    } else if (connect.status === 'timeout') {
      lines.push(`connect(): Timeout nach ${Math.round(Number(connect.ms) / 1000) || 15} s`);
    } else if (connect.status === 'false') {
      lines.push('connect(): false');
    } else if (connect.status === 'error') {
      lines.push(`connect(): Fehler: ${sanitizeReportText(connect.message || 'unbekannt', 160)}`);
    } else {
      lines.push('connect(): nicht gestartet');
    }

    lines.push('SDK-Ereignisse:');
    if (!events.length) {
      lines.push('  (keine)');
    } else {
      events.forEach((event) => {
        const raw = event && typeof event === 'object' ? event : {};
        const type = sanitizeReportText(raw.type || 'ereignis', 60);
        const message = raw.message ? `: ${sanitizeReportText(raw.message, 200)}` : '';
        lines.push(`  [${eventTime(raw.at)}] ${type}${message}`);
      });
    }

    if (testPlay.started) {
      const http = Number.isFinite(Number(testPlay.status)) ? Math.round(Number(testPlay.status)) : 0;
      const device = testPlay.device ? 'ja' : 'nein';
      const sound = testPlay.sound ? 'ja' : 'nein';
      const parts = [`HTTP ${http}`, `Gerät erschienen: ${device}`, `Ton laut Player-State: ${sound}`];
      if (Number.isFinite(Number(testPlay.positionMs))) {
        parts.push(`Position ${Math.max(0, Math.round(Number(testPlay.positionMs)))} ms`);
      }
      if (typeof testPlay.paused === 'boolean') parts.push(`paused=${testPlay.paused}`);
      if (testPlay.error) parts.push(`Meldung: ${sanitizeReportText(testPlay.error, 160)}`);
      lines.push(`Testtitel abspielen: ${parts.join(' · ')}`);
    } else {
      lines.push('Testtitel abspielen: nicht gestartet');
    }
    lines.push('Hinweis: Keine Tokens, Client-ID, E-Mail, Benutzername, Konto-ID oder Gerätenamen im Bericht.');
    return lines.join('\n');
  }

  window.CMSpotifyReport = { sanitizeReportText, buildReport };
})();
