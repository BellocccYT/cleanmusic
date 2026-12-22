'use strict';

/**
 * electron-builder Signatur-Hook fuer CastLabs EVS (VMP, "streaming").
 *
 * Wird von electron-builder NACH dem Bearbeiten der Windows-Ressourcen
 * (Icon/Version) und einer eventuellen Code-Signatur aufgerufen. Ohne diese
 * VMP-Signatur lehnt Spotifys Lizenzserver die Wiedergabe ab (HTTP 500 auf
 * /v1/widevine-license/v1/audio/license).
 *
 * Einmalig auf dem Build-PC:
 *   python -m pip install --upgrade castlabs-evs
 *   python -m castlabs_evs.account signup
 *
 * Notfall (z. B. CI ohne EVS-Konto): CLEANMUSIC_SKIP_VMP_SIGN=1 setzen – der
 * Build laeuft dann durch, ist aber nicht fuer Spotify-Wiedergabe signiert.
 * Python-Pfad bei Bedarf ueber CLEANMUSIC_PYTHON uebersetzen.
 */
const path = require('node:path');
const { execFileSync } = require('node:child_process');

const signedDirs = new Set();

module.exports = async function signWithEvs(configuration) {
  const file = String((configuration && configuration.path) || '');
  if (path.basename(file).toLowerCase() !== 'cleanmusic.exe') return;
  const appOutDir = path.dirname(file);
  if (signedDirs.has(appOutDir)) return;
  signedDirs.add(appOutDir);
  if (process.env.CLEANMUSIC_SKIP_VMP_SIGN === '1') {
    console.log('EVS: VMP-Signatur uebersprungen (CLEANMUSIC_SKIP_VMP_SIGN=1)');
    return;
  }
  const python = process.env.CLEANMUSIC_PYTHON || 'python';
  console.log(`EVS: VMP-Signatur (streaming) fuer ${appOutDir}`);
  try {
    execFileSync(python, ['-m', 'castlabs_evs.vmp', 'sign-pkg', appOutDir], { stdio: 'inherit' });
  } catch (error) {
    throw new Error(
      'EVS-VMP-Signatur fehlgeschlagen. Einmalig "python -m castlabs_evs.account signup" ausfuehren ' +
        '(castlabs-evs muss installiert sein) oder CLEANMUSIC_SKIP_VMP_SIGN=1 setzen – ohne Signatur ' +
        `akzeptiert Spotify die Wiedergabe nicht. ${error && error.message ? error.message : ''}`
    );
  }
};
